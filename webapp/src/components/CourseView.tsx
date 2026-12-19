import { useEffect, useState } from 'react';
import { newId, studentMessage, teacherMessage, useApi } from '../api';
import { placeBelow } from '../lib/board';
import { BoardNode, ChatMsg, Course } from '../types';
import { ChatPanel } from './ChatPanel';
import { ExercisesDialog } from './ExercisesDialog';
import { Whiteboard } from './Whiteboard';

const DRAW_MS = 4200; // pause between cards while the lesson plays, like a teacher writing
const STEP_PAUSE_MS = 2800; // pause before the teacher moves to the next point

const PHASE_LABEL: Record<Course['phase'], string> = {
  upload: 'Attach material', planning: 'Planning', teaching: 'Teaching',
  quiz: 'QCM', exercises: 'Exercises', done: 'Complete 🎉',
};

function planText(course: Course): string {
  return [`Objective: ${course.objective}`, 'Steps:', ...course.steps.map((s, i) => `${i + 1}. ${s.title} — ${s.goal}`)].join('\n');
}

export function CourseView({ course, onUpdate, onBack }: {
  course: Course; onUpdate: (c: Course) => void; onBack: () => void;
}) {
  const api = useApi();
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState('');
  const [toast, setToast] = useState('');
  const [exercisesOpen, setExercisesOpen] = useState(false);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const pendingCards = course.board.filter((n) => n.hidden).length;

  const update = (patch: Partial<Course>) => onUpdate({ ...course, ...patch, updatedAt: Date.now() });
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true); setBusyLabel(label); setToast('');
    try { await fn(); }
    catch (e) { setToast(`⚠ ${(e as Error).message || 'Something went wrong.'}`); setPlaying(false); }
    finally { setBusy(false); }
  };

  const advance = () => run('Writing the next point on the board…', async () => {
    const steps = course.steps.map((s, i) => (i <= course.currentStep ? { ...s, status: 'done' as const } : s));
    const next = course.currentStep + 1;
    if (next >= steps.length) {
      const quiz = await api.quiz(course.title, course.level, planText(course), course.chunks);
      update({ steps, phase: 'quiz', board: [...course.board, ...placeBelow(quiz.nodes, course.board)], messages: [...course.messages, teacherMessage(quiz.intro, 'quiz')] });
      return;
    }
    const step = steps[next];
    const taught = await api.teach({
      level: course.level, stepTitle: step.title, stepGoal: step.goal, stepIndex: next + 1,
      totalSteps: steps.length, previousSteps: steps.slice(0, next).map((s) => s.title), chunks: course.chunks, sections: step.sections ?? [],
      brief: course.brief,
    });
    update({
      steps: steps.map((s, i) => (i === next ? { ...s, status: 'current' as const } : s)),
      currentStep: next, phase: 'teaching',
      board: [...course.board, ...placeBelow(taught.nodes, course.board)],
      messages: [...course.messages, teacherMessage(taught.intro, 'teach')],
    });
  });

  // Draws the next hidden card on the board, one at a time, panning the camera to it.
  const drawNext = () => {
    const next = course.board.find((n) => n.hidden);
    if (!next) return;
    setFocusId(next.id);
    update({ board: course.board.map((n) => (n.id === next.id ? { ...n, hidden: false } : n)) });
  };

  const continueLesson = () => (pendingCards > 0 ? drawNext() : advance());

  // Autoplay: the teacher draws the lesson on its own, card by card, then moves to the next point.
  // Paused while busy; any error stops it so it never retries in a loop.
  useEffect(() => {
    if (!playing || busy || course.phase !== 'teaching') return;
    if (pendingCards > 0) {
      const t = window.setTimeout(drawNext, DRAW_MS);
      return () => window.clearTimeout(t);
    }
    if (course.currentStep + 1 < course.steps.length) {
      const t = window.setTimeout(advance, STEP_PAUSE_MS);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [playing, busy, course.board, course.phase, course.currentStep]);

  const ask = (question: string) => run('Thinking about your question…', async () => {
    const result = await api.ask({
      level: course.level, question, currentStep: course.steps[course.currentStep]?.title || '',
      upcomingSteps: course.steps.slice(course.currentStep + 1).map((s) => s.title),
      pastSteps: course.steps.slice(0, course.currentStep).map((s) => s.title),
      chunks: course.chunks, brief: course.brief,
    });
    const extra: BoardNode[] = [];
    if (result.boardNode) extra.push({ ...result.boardNode, id: newId('n') });
    if (result.defer && result.deferNote && !extra.length) {
      extra.push({ id: newId('n'), type: 'callout', x: 80, y: 90, title: 'Good question — later!', text: result.deferNote, tone: 'info' });
    }
    const placed = placeBelow(extra, course.board);
    const messages: ChatMsg[] = [...course.messages, studentMessage(question), teacherMessage(result.answer, result.defer ? 'defer' : 'answer')];
    update({ board: [...course.board, ...placed], messages });
  });

  const quiz = () => run('Building your QCM…', async () => {
    const result = await api.quiz(course.title, course.level, planText(course), course.chunks);
    update({ phase: 'quiz', board: [...course.board, ...placeBelow(result.nodes, course.board)], messages: [...course.messages, teacherMessage(result.intro, 'quiz')] });
  });

  const exercises = (worksheetText: string) => run('Preparing practice exercises…', async () => {
    const result = await api.exercises(course.title, course.level, planText(course), worksheetText, course.chunks);
    update({ phase: 'done', board: [...course.board, ...placeBelow(result.nodes, course.board)], messages: [...course.messages, teacherMessage(result.intro, 'exercise')] });
  });

  const patchBoard = (board: BoardNode[]) => update({ board });

  return (
    <div className="course-view">
      <header className="course-header">
        <button className="back-btn" onClick={onBack}>← Courses</button>
        <div className="course-heading">
          <h1>{course.title}</h1>
          <span className="badge">{PHASE_LABEL[course.phase]}</span>
          <span className="badge badge-level">{course.level}</span>
        </div>
        <div className="course-meta">{course.chunkCount} chunks · {course.steps.length} steps · in memory only</div>
      </header>

      {toast && <div className="toast" onClick={() => setToast('')}>{toast}</div>}

      <div className="workspace">
        <Whiteboard
          course={course} nodes={course.board} busy={busy}
          onMoveNode={(id, x, y) => patchBoard(course.board.map((n) => n.id === id ? { ...n, x, y } : n))}
          onAddSticky={(n) => patchBoard([...course.board, n])}
          onEditSticky={(id, text) => patchBoard(course.board.map((n) => n.id === id ? { ...n, text } : n))}
          onDeleteNode={(id) => patchBoard(course.board.filter((n) => n.id !== id))}
          onAdvance={continueLesson} onQuiz={quiz} onExercises={() => setExercisesOpen(true)}
          pendingCards={pendingCards} focusId={focusId}
          playing={playing} onTogglePlay={() => setPlaying((p) => !p)}
        />
        <ChatPanel
          messages={course.messages} busy={busy} busyLabel={busyLabel} phase={course.phase}
          onAsk={ask} onAdvance={continueLesson} onQuiz={quiz} onExercises={() => setExercisesOpen(true)}
          pendingCards={pendingCards}
        />
      </div>

      {exercisesOpen && <ExercisesDialog onClose={() => setExercisesOpen(false)} onGenerate={(text) => { setExercisesOpen(false); exercises(text); }} />}
    </div>
  );
}
