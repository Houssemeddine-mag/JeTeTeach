export type Level = 'beginner' | 'intermediate' | 'advanced';
export type Phase = 'upload' | 'planning' | 'teaching' | 'quiz' | 'exercises' | 'done';

export type NodeType =
  | 'title' | 'objective' | 'plan' | 'note' | 'example' | 'diagram'
  | 'callout' | 'checkpoint' | 'quiz' | 'exercise' | 'sticky';

export interface BoardNode {
  id: string;
  type: NodeType;
  x: number;
  y: number;
  title?: string;
  text?: string;
  bullets?: string[];
  items?: string[];
  steps?: { title: string; description?: string }[];
  mermaid?: string;
  options?: string[];
  answer?: number;
  explanation?: string;
  tone?: 'info' | 'warn' | 'success';
  meta?: string;
  stepId?: string;
  /** Card this one hangs from (mind map / roadmap connector). */
  parentId?: string;
  color?: 'blue' | 'red' | 'green' | 'amber' | 'violet';
  /** Card is on the board but not yet drawn by the teacher. */
  hidden?: boolean;
}

export interface PlanResult {
  title: string;
  level: Level;
  objective: string;
  outcomes: string[];
  prerequisites: string[];
  steps: CourseStep[];
  board: BoardNode[];
  intro: string;
}

export interface TeachResult { intro: string; nodes: BoardNode[]; defer: boolean; deferNote: string }
export interface AskResult { answer: string; defer: boolean; deferNote: string; boardNode: BoardNode | null }
export interface QuizResult { intro: string; nodes: BoardNode[] }
export interface ExercisesResult { intro: string; nodes: BoardNode[]; fromWeb: boolean }

export interface CourseStep {
  id: string; title: string; goal: string; status: 'pending' | 'current' | 'done';
  /** 0-based indexes of the document sections (see sectionsOf) this step teaches from. */
  sections?: number[];
}

/** What the teacher understood from one part of the document. */
export interface SectionNote { source: string; heading: string; points: string[]; terms: string[] }

export interface CourseChunk { text: string; source: string }

export interface CourseBrief {
  summary: string;
  topics: string[];
  concepts: string[];
  prerequisites: string[];
  suggestedFlow: string[];
}

export interface Course {
  id: string;
  uid?: string;
  title: string;
  level: Level;
  phase: Phase;
  objective: string;
  outcomes: string[];
  steps: CourseStep[];
  currentStep: number;
  board: BoardNode[];
  chunks: CourseChunk[];
  brief?: CourseBrief;
  messages: ChatMsg[];
  fileCount: number;
  chunkCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChatMsg {
  id: string;
  role: 'student' | 'teacher';
  text: string;
  kind: 'normal' | 'plan' | 'teach' | 'answer' | 'defer' | 'system' | 'quiz' | 'exercise';
  createdAt: number;
}

export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'openrouter' | 'opencode' | 'huggingface' | 'ollama';

export interface ModelConfig {
  provider: ProviderId;
  model: string;
  apiKey?: string;
  baseUrl?: string;
}

export interface SearchConfig { provider: 'none' | 'serper' | 'brave'; apiKey?: string }

export interface RetrievedChunk { id: string; text: string; source: string; locator: string; score: number }

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }
export interface ChatOptions { temperature?: number; maxTokens?: number; jsonMode?: boolean; timeoutMs?: number }
