import { z } from 'zod';
import { chat } from './providers';
import { CourseChunk, formatContext, retrieve, sectionsOf } from './rag';
import {
  answerPrompt, batchNotePrompt, briefPrompt, exercisesPrompt, formatBrief, notePrompt, plannerPrompt, quizPrompt, repairPrompt, teachPrompt,
} from './prompts';
import { formatSearch, searchWeb } from './search';
import {
  BoardNode, CourseBrief, CourseStep, Level, ModelConfig, NodeType, RetrievedChunk, SearchConfig, SectionNote,
} from '../types';
import { CARD_COLORS, estimateHeight, gridLayout, treeLayout } from './board';
import { extractJson, safeId } from './utils';

const str = () => z.string().catch('');
const strArr = () => z.array(z.string()).catch([]);

const nodeSchema = z.object({
  type: z.enum(['title', 'objective', 'plan', 'note', 'example', 'diagram', 'callout', 'checkpoint', 'quiz', 'exercise', 'sticky']).catch('note'),
  title: z.string().optional(), text: z.string().optional(),
  bullets: z.array(z.string()).optional(), items: z.array(z.string()).optional(),
  steps: z.array(z.object({ title: z.string().catch(''), description: z.string().optional() })).optional(),
  mermaid: z.string().optional(), options: z.array(z.string()).optional(),
  answer: z.number().int().optional(), explanation: z.string().optional(),
  tone: z.enum(['info', 'warn', 'success']).optional(), meta: z.string().optional(),
  /** Index (0-based, earlier in this list) of the card this one hangs from on the board. */
  under: z.number().int().optional().catch(undefined),
  color: z.enum(CARD_COLORS).optional().catch(undefined),
});

const planSchema = z.object({
  title: str(), level: str(), objective: str(), outcomes: strArr(), prerequisites: strArr(),
  steps: z.array(z.object({ id: str(), title: str(), goal: str(), keyIdeas: strArr(), sections: z.array(z.unknown()).catch([]) })).catch([]),
  estimatedSessions: z.string().optional(),
});
const teachSchema = z.object({ intro: str(), nodes: z.array(nodeSchema).catch([]), defer: z.boolean().catch(false), deferNote: z.string().optional() });
const answerSchema = z.object({ answer: str(), defer: z.boolean().catch(false), deferNote: z.string().optional(), boardNode: nodeSchema.nullable().optional() });
const quizSchema = z.object({
  introduction: str().optional(),
  questions: z.array(z.object({ question: str(), options: strArr(), answer: z.number().int().catch(0), explanation: z.string().optional() })).catch([]),
});
const exercisesSchema = z.object({
  introduction: str().optional(),
  exercises: z.array(z.object({ title: str(), statement: str(), difficulty: z.enum(['easy', 'medium', 'hard']).catch('medium'), hint: z.string().optional(), solution: str() })).catch([]),
});

const noteSchema = z.object({ heading: str(), points: strArr(), terms: strArr() });

const batchSchema = z.object({ parts: z.array(noteSchema).catch([]) });

const briefSchema = z.object({
  summary: str(), topics: strArr(), concepts: strArr(), prerequisites: strArr(), suggestedFlow: strArr(),
});

/** Batches read in parallel. Rate limits are handled by retries, so a few requests in flight is safe. */
const READ_CONCURRENCY = 3;
/** Consecutive sections sent in one reading request, limited by count and by characters. */
const BATCH_MAX_SECTIONS = 4;
const BATCH_MAX_CHARS = 24000;
/** Upper bound of document text a single teaching step may draw on. */
const MAX_TEACH_CHARS = 40000;

/** JSON mode → validate → one repair call → deterministic fallback. Keeps weak models usable. */
/** Free tiers rate-limit hard: wait and retry instead of failing the whole course. */
async function withRateRetry<T>(fn: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const msg = (err as Error).message || '';
      const timedOut = /timed out/i.test(msg);
      if (attempt >= 3 || !(timedOut || /429|quota|exhausted|rate.?limit|too many/i.test(msg))) throw err;
      await new Promise((resolve) => setTimeout(resolve, timedOut ? 1000 : 15000 * (attempt + 1)));
    }
  }
}

async function structured<T extends z.ZodTypeAny>(schema: T, baseMessages: Parameters<typeof chat>[0], config: ModelConfig): Promise<z.infer<T>> {
  let messages = baseMessages;
  let lastError = 'unknown error';
  for (let attempt = 0; attempt < 2; attempt++) {
    // Provider failures (bad key, unknown model, quota) are shown to the student as they are.
    const result = await withRateRetry(() => chat(messages, config, { temperature: 0.3, maxTokens: 4096, jsonMode: true }));
    let raw = '';
    try {
      raw = extractJson(result);
      const safe = schema.safeParse(JSON.parse(raw));
      if (safe.success) return safe.data;
      lastError = safe.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ').slice(0, 1200);
    } catch (err) {
      lastError = (err as Error).message.slice(0, 1200);
    }
    const repair = repairPrompt(raw || '(no output)', lastError);
    messages = [...messages, { role: 'assistant', content: (raw || '').slice(0, 3000) }, repair[repair.length - 1]];
  }
  console.warn('structured output degraded, using schema fallback', lastError);
  return schema.parse({}) as z.infer<T>;
}

/**
 * Places cards with their real estimated heights. With `under`, cards form a mind map / roadmap tree
 * (each card hangs from its parent); otherwise they fill a grid of `columns`.
 */
function layout(rawNodes: z.infer<typeof nodeSchema>[], columns = 2): BoardNode[] {
  const parents = treeParents(rawNodes);
  const sizes = rawNodes.map((n) => estimateHeight(n));
  const pos = parents ? treeLayout(sizes, parents) : gridLayout(sizes, columns);
  const ids = rawNodes.map(() => safeId('n'));
  return rawNodes.map((n, i) => ({
    id: ids[i], type: (n.type || 'note') as NodeType, x: pos[i].x, y: pos[i].y,
    parentId: parents && parents[i] >= 0 ? ids[parents[i]] : undefined,
    title: n.title || '', text: n.text || '', bullets: n.bullets?.filter(Boolean) || [],
    items: n.items?.filter(Boolean) || [], steps: n.steps?.filter((s) => s.title) || [],
    mermaid: n.mermaid || '', options: n.options?.filter(Boolean) || [], answer: n.answer ?? 0,
    explanation: n.explanation || '', tone: n.tone || 'info', meta: n.meta || '', color: n.color,
  }));
}

/** Parent index per card when the model gave a structure; cards without a valid `under` hang from the card before. */
function treeParents(rawNodes: z.infer<typeof nodeSchema>[]): number[] | null {
  if (!rawNodes.some((n) => typeof n.under === 'number')) return null;
  return rawNodes.map((n, i) => (typeof n.under === 'number' && n.under >= 0 && n.under < i ? n.under : i - 1));
}

type Ctx = { chunks: CourseChunk[]; chatConfig: ModelConfig; brief?: CourseBrief | null };

/**
 * Map step: the file-understanding model reads every section of the documents once, in order,
 * and writes a short note on what the student must learn from it.
 */
/** Groups consecutive section indexes so one request reads several sections without exceeding the limits. */
function batchSections(sections: CourseChunk[][]): number[][] {
  const batches: number[][] = [];
  let current: number[] = [];
  let size = 0;
  sections.forEach((s, i) => {
    const len = s.reduce((n, c) => n + c.text.length, 0);
    if (current.length && (current.length >= BATCH_MAX_SECTIONS || size + len > BATCH_MAX_CHARS)) {
      batches.push(current);
      current = [];
      size = 0;
    }
    current.push(i);
    size += len;
  });
  if (current.length) batches.push(current);
  return batches;
}

export async function readSections(input: {
  title: string; chunks: CourseChunk[]; chatConfig: ModelConfig; onProgress?: (done: number, total: number) => void;
}): Promise<SectionNote[]> {
  const sections = sectionsOf(input.chunks);
  const sourceOf = (i: number) => [...new Set(sections[i].map((c) => c.source))].join(', ');
  const textOf = (i: number) => sections[i].map((c) => c.text).join('\n');
  const notes: SectionNote[] = new Array(sections.length);
  const batches = batchSections(sections);
  let next = 0;
  let done = 0;
  const readOne = async (i: number) => {
    const source = sourceOf(i);
    const note = await structured(noteSchema, notePrompt({
      title: input.title, part: i + 1, total: sections.length, source, text: textOf(i),
    }), input.chatConfig);
    notes[i] = { source, heading: note.heading, points: note.points, terms: note.terms };
  };
  const readBatch = async (ids: number[]) => {
    if (ids.length === 1) return readOne(ids[0]);
    // One request for several parts; if the reply does not hold one note per part, read them one by one.
    const raw = await withRateRetry(() => chat(batchNotePrompt({
      title: input.title,
      parts: ids.map((i) => ({ part: i + 1, total: sections.length, source: sourceOf(i), text: textOf(i) })),
    }), input.chatConfig, { temperature: 0.3, maxTokens: 6000, jsonMode: true }));
    let parts: z.infer<typeof noteSchema>[] = [];
    try {
      parts = batchSchema.parse(JSON.parse(extractJson(raw))).parts;
    } catch {
      parts = [];
    }
    // Parts the reply holds are kept; only the missing ones are read again, one by one.
    ids.forEach((i, k) => {
      if (parts[k]) notes[i] = { source: sourceOf(i), heading: parts[k].heading, points: parts[k].points, terms: parts[k].terms };
    });
    for (const i of ids) if (!notes[i]) await readOne(i);
  };
  const worker = async () => {
    while (next < batches.length) {
      const ids = batches[next++];
      await readBatch(ids);
      done += ids.length;
      input.onProgress?.(done, sections.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(READ_CONCURRENCY, batches.length) }, worker));
  if (!notes.some((n) => n.heading || n.points.length)) {
    throw new Error('The model could not read your documents. Check the file-understanding model in Settings and try again.');
  }
  return notes;
}

/** Numbered, readable form of the notes, used by the brief and the planner. */
function formatNotes(notes: SectionNote[]): string {
  return notes.map((n, i) => {
    const lines = [`S${i + 1} · ${n.source} · ${n.heading || '(no heading)'}`, ...n.points.map((p) => `- ${p}`)];
    if (n.terms.length) lines.push(`Terms: ${n.terms.join(', ')}`);
    return lines.join('\n');
  }).join('\n\n');
}

/** Each section belongs to exactly one step; unclaimed sections join the nearest step before them. */
function assignSections(claims: number[][], total: number): number[][] {
  const owner = new Array<number>(total).fill(-1);
  claims.forEach((ids, step) => ids.forEach((k) => {
    if (Number.isInteger(k) && k >= 0 && k < total && owner[k] < 0) owner[k] = step;
  }));
  let carry = owner.find((o) => o >= 0) ?? 0;
  for (let k = 0; k < total; k++) {
    if (owner[k] < 0) owner[k] = carry;
    else carry = owner[k];
  }
  return claims.map((_, step) => owner.flatMap((o, k) => (o === step ? [k] : [])));
}

/** Reduce step: a short brief of the whole course, written from the section notes. */
export async function buildBrief(input: { title: string; notes: SectionNote[]; chatConfig: ModelConfig }): Promise<CourseBrief | null> {
  const brief = await structured(briefSchema, briefPrompt({ title: input.title, material: formatNotes(input.notes) }), input.chatConfig);
  return brief.summary.trim() || brief.topics.length ? brief : null;
}

export async function buildPlan(input: {
  title: string; level: Level; notes: SectionNote[]; brief?: CourseBrief | null; chatConfig: ModelConfig;
}) {
  const plan = await structured(planSchema, plannerPrompt({
    title: input.title, level: input.level, material: formatNotes(input.notes), totalSections: input.notes.length,
    brief: input.brief ? formatBrief(input.brief) : undefined,
  }), input.chatConfig);
  const picked = (plan.steps.length ? plan.steps : [{ id: 's1', title: input.title, goal: 'Learn the fundamentals.', keyIdeas: [], sections: [] }]).slice(0, 12);
  // The planner numbers parts from S1; sections are stored 0-based.
  const owned = assignSections(picked.map((s) => s.sections.map((n) => Number(String(n).replace(/\D/g, '')) - 1)), input.notes.length);
  const steps: CourseStep[] = picked
    .map((s, i) => ({ id: s.id || `s${i + 1}`, title: s.title || `Step ${i + 1}`, goal: s.goal || '', status: i === 0 ? 'current' : 'pending', sections: owned[i] }));
  // Plan cards are drawn by the teacher too, one by one, starting with the title.
  const board = layout([
    { type: 'title', title: plan.title || input.title, text: 'Our learning journey starts here. ✨' },
    { type: 'objective', title: 'What we will achieve', items: [plan.objective || 'Understand the essentials of this course.'], meta: input.level },
    { type: 'objective', title: 'By the end, you will be able to…', items: plan.outcomes.length ? plan.outcomes : ['Explain the core ideas in your own words.'] },
    { type: 'plan', title: 'Our plan', steps: steps.map((s) => ({ title: s.title, description: s.goal })), text: plan.estimatedSessions || '', meta: plan.prerequisites.length ? `Helpful before we start: ${plan.prerequisites.join(', ')}` : '' },
  ] as z.infer<typeof nodeSchema>[]).map((n) => ({ ...n, hidden: true }));
  return {
    title: plan.title || input.title, level: input.level, objective: plan.objective || '',
    outcomes: plan.outcomes, prerequisites: plan.prerequisites, steps, board,
    intro: `Here is our plan, ${plan.objective || 'and we will learn this together step by step'}. We'll take it one small step at a time — you can ask me anything. Ready when you are!`,
  };
}

/** Full text of the sections a step teaches from, in document order, capped to keep the prompt readable. */
function sectionChunks(chunks: CourseChunk[], sectionIds: number[]): RetrievedChunk[] {
  const sections = sectionsOf(chunks);
  const picked: RetrievedChunk[] = [];
  let size = 0;
  for (const id of [...new Set(sectionIds)].sort((a, b) => a - b)) {
    for (const c of sections[id] || []) {
      if (size >= MAX_TEACH_CHARS) return picked;
      picked.push({ id: `c${picked.length}`, text: c.text, source: c.source, locator: `section ${id + 1}`, score: 1 });
      size += c.text.length;
    }
  }
  return picked;
}

export async function teachStep(input: {
  level: Level; stepTitle: string; stepGoal: string; stepIndex: number; totalSteps: number; previousSteps: string[]; sections: number[];
} & Ctx) {
  const chunks = input.sections.length
    ? sectionChunks(input.chunks, input.sections)
    : retrieve(input.chunks, `${input.stepTitle} ${input.stepGoal}`);
  const result = await structured(teachSchema, teachPrompt({
    level: input.level, stepTitle: input.stepTitle, stepGoal: input.stepGoal,
    stepIndex: input.stepIndex, totalSteps: input.totalSteps, previousSteps: input.previousSteps, chunks,
    brief: input.brief ? formatBrief(input.brief) : undefined,
  }), input.chatConfig);
  const raw = [...result.nodes];
  if (!raw.some((n) => n.type === 'checkpoint')) {
    raw.push({ type: 'checkpoint', title: 'Quick check', text: 'Ready for the next point, or do you have a question?', under: Math.max(0, raw.length - 1) });
  }
  // Taught cards start hidden; the teacher draws them one by one on the board.
  const nodes = layout(raw).map((n) => ({ ...n, stepId: `s${input.stepIndex}`, hidden: true }));
  return { intro: result.intro || `Let's look at "${input.stepTitle}" together.`, nodes, defer: result.defer, deferNote: result.deferNote || '' };
}

export async function askQuestion(input: {
  level: Level; question: string; currentStep: string; upcomingSteps: string[]; pastSteps: string[];
} & Ctx) {
  const chunks = retrieve(input.chunks, input.question);
  const result = await structured(answerSchema, answerPrompt({
    level: input.level, question: input.question, currentStep: input.currentStep,
    upcomingSteps: input.upcomingSteps, pastSteps: input.pastSteps, chunks,
    brief: input.brief ? formatBrief(input.brief) : undefined,
  }), input.chatConfig);
  let answer = result.answer || 'Good question — let me think about that with you.';
  if (result.defer && result.deferNote) answer += `\n\n${result.deferNote}`;
  const boardNode = result.boardNode ? layout([result.boardNode])[0] : null;
  return { answer, defer: result.defer, deferNote: result.deferNote || '', boardNode };
}

export async function buildQuiz(input: { title: string; level: Level; planText: string } & Ctx) {
  const chunks = retrieve(input.chunks, `quiz review of ${input.title}: ${input.planText}`);
  const result = await structured(quizSchema, quizPrompt({ level: input.level, title: input.title, plan: input.planText, chunks }), input.chatConfig);
  const questions = result.questions.length ? result.questions : [{ question: 'What is the main idea of this course?', options: ['We will practice it', 'We will memorize it', 'We will understand it step by step', 'We will skip it'], answer: 2, explanation: 'We learn by understanding one small step at a time.' }];
  const header = { type: 'title', title: 'QCM — What did we learn?', text: result.introduction || 'Try these without looking back. No pressure!', meta: 'final check' } as z.infer<typeof nodeSchema>;
  const cards = questions.map((q, i) => ({ type: 'quiz', title: `Question ${i + 1}`, text: q.question, options: q.options.slice(0, 4), answer: Math.min(Math.max(q.answer, 0), 3), explanation: q.explanation || '', meta: `QCM · ${input.title}` }) as z.infer<typeof nodeSchema>);
  return { intro: result.introduction || 'Here is a short QCM to check your understanding. Take your time! 💡', nodes: layout([header, ...cards]) };
}

export async function buildExercises(input: {
  title: string; level: Level; planText: string; worksheetText: string; searchConfig: SearchConfig;
} & Ctx) {
  const topic = `${input.title} ${input.planText}`;
  const online = input.worksheetText.trim() ? [] : await searchWeb(`${topic} exercises with solutions`, input.searchConfig);
  const chunks = retrieve(input.chunks, `${topic} practice exercises`);
  const result = await structured(exercisesSchema, exercisesPrompt({
    level: input.level, title: input.title, plan: input.planText,
    worksheetText: input.worksheetText || '', webContext: formatSearch(online), chunks,
  }), input.chatConfig);
  const exercises = result.exercises.length ? result.exercises : [{ title: 'Practice', statement: `Explain one idea from ${input.title} in your own words.`, difficulty: 'easy' as const, hint: 'Start with the simplest example.', solution: 'Any accurate explanation in plain words is correct.' }];
  const header = { type: 'title', title: 'Practice time ✏️', text: result.introduction || 'Try these, then open the solution to check your work.', meta: input.worksheetText.trim() ? 'based on your TDs' : 'found & adapted online' } as z.infer<typeof nodeSchema>;
  const cards = exercises.map((ex, i) => ({ type: 'exercise', title: `Exercise ${i + 1} — ${ex.title} (${ex.difficulty})`, text: ex.statement, bullets: ex.hint ? [ex.hint] : [], explanation: ex.solution, meta: `TD / exercise · ${input.title}` }) as z.infer<typeof nodeSchema>);
  return { intro: result.introduction || 'Here are some exercises to practice. Give them a try! ✏️', nodes: layout([header, ...cards]), fromWeb: !input.worksheetText.trim() && online.length > 0 };
}

export { formatContext };
