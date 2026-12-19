import { askQuestion, buildBrief, buildExercises, buildPlan, buildQuiz, readSections, teachStep } from './lib/agent';
import { chunkText, extractText } from './lib/rag';
import { useSettings } from './settings';
import { AskResult, ChatMsg, CourseBrief, CourseChunk, ExercisesResult, Level, PlanResult, QuizResult, SectionNote, TeachResult } from './types';

export function newId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/** All AI work runs in the browser. No backend, no Firestore, no Storage. */
export function useApi() {
  const { chat, embedding, search } = useSettings();

  return {
    parseFiles: async (files: File[], pastedText = ''): Promise<{ chunks: CourseChunk[]; sources: string[] }> => {
      const chunks: CourseChunk[] = [];
      const sources: string[] = [];
      for (const file of files) {
        const text = await extractText(file);
        sources.push(file.name);
        chunkText(text).forEach((part) => chunks.push({ text: part, source: file.name }));
      }
      if (pastedText.trim()) {
        chunkText(pastedText).forEach((part, i) => chunks.push({ text: part, source: `Pasted text ${i + 1}` }));
        sources.push('Pasted text');
      }
      return { chunks, sources };
    },
    read: (title: string, chunks: CourseChunk[], onProgress: (done: number, total: number) => void): Promise<SectionNote[]> =>
      readSections({ title, chunks, chatConfig: embedding, onProgress }),
    brief: (title: string, notes: SectionNote[]): Promise<CourseBrief | null> =>
      buildBrief({ title, notes, chatConfig: embedding }),
    plan: (title: string, level: Level, notes: SectionNote[], brief?: CourseBrief | null): Promise<PlanResult> =>
      buildPlan({ title, level, notes, brief, chatConfig: chat }),
    teach: (input: {
      level: Level; stepTitle: string; stepGoal: string; stepIndex: number; totalSteps: number;
      previousSteps: string[]; chunks: CourseChunk[]; sections: number[]; brief?: CourseBrief | null;
    }): Promise<TeachResult> => teachStep({ ...input, chatConfig: chat }),
    ask: (input: {
      level: Level; question: string; currentStep: string; upcomingSteps: string[];
      pastSteps: string[]; chunks: CourseChunk[]; brief?: CourseBrief | null;
    }): Promise<AskResult> => askQuestion({ ...input, chatConfig: chat }),
    quiz: (title: string, level: Level, planText: string, chunks: CourseChunk[]): Promise<QuizResult> =>
      buildQuiz({ title, level, planText, chunks, chatConfig: chat }),
    exercises: (title: string, level: Level, planText: string, worksheetText: string, chunks: CourseChunk[]): Promise<ExercisesResult> =>
      buildExercises({ title, level, planText, worksheetText, searchConfig: search, chunks, chatConfig: chat }),
  };
}

export const teacherMessage = (text: string, kind: ChatMsg['kind'] = 'normal'): ChatMsg => ({
  id: newId('m'), role: 'teacher', text, kind, createdAt: Date.now(),
});

export const studentMessage = (text: string): ChatMsg => ({
  id: newId('m'), role: 'student', text, kind: 'normal', createdAt: Date.now(),
});

export const newSticky = (text: string, x: number, y: number) => ({
  id: newId('sticky'), type: 'sticky' as const, x, y, title: 'My note', text, tone: 'info' as const,
});
