import { SearchConfig } from '../types';

export interface SearchResult { title: string; url: string; snippet: string }

/** Best-effort, CORS-friendly context lookup for exercise ideas (Wikipedia). */
export async function searchWeb(query: string, _config: Partial<SearchConfig> = {}): Promise<SearchResult[]> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&origin=*&srlimit=5`;
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = await res.json();
    return (data.query?.search || []).map((r: any) => ({
      title: r.title || '',
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent((r.title || '').replace(/ /g, '_'))}`,
      snippet: String(r.snippet || '').replace(/<[^>]+>/g, ''),
    }));
  } catch {
    return [];
  }
}

export function formatSearch(results: SearchResult[]): string {
  if (!results.length) return '(no online results available — generate exercises from the course material)';
  return results.map((r, i) => `[${i + 1}] ${r.title}\n${r.url}\n${r.snippet}`).join('\n\n');
}
