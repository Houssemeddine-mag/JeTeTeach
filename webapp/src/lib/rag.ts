import JSZip from 'jszip';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { RetrievedChunk } from '../types';

export interface CourseChunk { text: string; source: string }

export async function extractText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  try {
    if (name.endsWith('.pdf')) {
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
      const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      const parts: string[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        // Keep line ends so headings, lists and formulas stay on their own lines.
        parts.push(content.items.map((item: any) => (item.str || '') + (item.hasEOL ? '\n' : ' ')).join(''));
      }
      return parts.join('\n');
    }
    if (name.endsWith('.docx')) {
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const xml = await zip.file('word/document.xml')?.async('string');
      if (!xml) throw new Error('word/document.xml not found');
      const parsed = new DOMParser().parseFromString(xml, 'application/xml');
      return Array.from(parsed.getElementsByTagName('w:t')).map((n) => n.textContent || '').join('');
    }
    return await file.text();
  } catch (err) {
    throw new Error(`Could not read ${file.name}: ${(err as Error).message}`);
  }
}

const MAX_CHUNK = 1200;
const OVERLAP = 200;

export function chunkText(text: string): string[] {
  const clean = text.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const chunks: string[] = [];
  let current = '';
  const push = () => { if (current.trim()) chunks.push(current.trim()); current = ''; };
  for (const para of clean.split(/\n\n+/)) {
    for (const piece0 of para.split(/(?<=[.!?؟。])\s+/).filter(Boolean)) {
      const pieces = piece0.length > MAX_CHUNK
        ? piece0.match(new RegExp(`.{1,${MAX_CHUNK}}`, 'g')) || [piece0]
        : [piece0];
      for (const piece of pieces) {
        if (current.length + piece.length + 1 > MAX_CHUNK) {
          const tail = current.slice(-OVERLAP);
          push();
          current = tail ? `${tail}\n${piece}` : piece;
        } else {
          current += `${current ? ' ' : ''}${piece}`;
        }
      }
    }
  }
  push();
  return chunks.filter((c) => c.length > 40);
}

const SECTION_MIN_CHARS = 6000;
const SECTION_MAX_COUNT = 36;

/**
 * Groups consecutive chunks into sections of roughly equal size (about 36 for a long document).
 * Every section is read once when a course is built, and the planner refers to them by number.
 */
export function sectionsOf(chunks: CourseChunk[]): CourseChunk[][] {
  const total = chunks.reduce((n, c) => n + c.text.length, 0);
  const target = Math.max(SECTION_MIN_CHARS, Math.ceil(total / SECTION_MAX_COUNT));
  const sections: CourseChunk[][] = [];
  let current: CourseChunk[] = [];
  let size = 0;
  for (const chunk of chunks) {
    if (current.length && size + chunk.text.length > target) {
      sections.push(current);
      current = [];
      size = 0;
    }
    current.push(chunk);
    size += chunk.text.length;
  }
  if (current.length) sections.push(current);
  return sections;
}

const STOP = new Set('the a an and or of to in on for with is are was were be been being this that these those it its as by at from not but if then than we you your our they their he she his her i me my do does did can could should would will just about into over under more most some any all one two how what when where why which who'.split(' '));

function tokens(text: string): string[] {
  return text.toLowerCase().split(/[^a-z0-9\u0600-\u06ff]+/).filter((t) => t.length > 2 && !STOP.has(t));
}

/** Lexical RAG over the chunks held in memory — no embeddings, no extra API calls. */
export function retrieve(chunks: CourseChunk[], query: string, k = 8): RetrievedChunk[] {
  if (!chunks.length) return [];
  const q = new Map<string, number>();
  for (const t of tokens(query)) q.set(t, (q.get(t) || 0) + 1);
  const scored = chunks.map((c, i) => {
    const body = tokens(c.text);
    let score = 0;
    for (const [token, weight] of q) {
      const hits = body.filter((b) => b === token).length;
      if (hits) score += weight * (1 + Math.min(hits, 4) * 0.5);
    }
    return { id: `c${i}`, text: c.text, source: c.source, locator: `chunk ${i + 1}`, score: score / Math.sqrt(body.length || 1) };
  });
  scored.sort((a, b) => b.score - a.score);
  const best = scored.filter((s) => s.score > 0).slice(0, k);
  return best.length ? best : scored.slice(0, Math.min(k, chunks.length));
}

export function formatContext(chunks: RetrievedChunk[]): string {
  if (!chunks.length) return '(No course material was provided. Teach from general knowledge but say so explicitly when you do.)';
  return chunks.map((c, i) => `[${i + 1}] Source: ${c.source} — ${c.locator}\n${c.text}`).join('\n\n---\n\n');
}
