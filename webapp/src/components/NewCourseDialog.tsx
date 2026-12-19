import { useRef, useState } from 'react';
import { newId, teacherMessage, useApi } from '../api';
import { useSettings } from '../settings';
import { BoardNode, Course, Level } from '../types';

const LEVELS: { id: Level; emoji: string; title: string; desc: string }[] = [
  { id: 'beginner', emoji: '🌱', title: 'Extra simplified', desc: 'Plain words, tiny examples, lots of encouragement. No jargon.' },
  { id: 'intermediate', emoji: '🌿', title: 'Intermediate', desc: 'Proper terms, the "why", short worked examples and diagrams.' },
  { id: 'advanced', emoji: '🌳', title: 'Advanced', desc: 'Precise definitions, trade-offs, edge cases and harder problems.' },
];

export function NewCourseDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (course: Course) => void }) {
  const api = useApi();
  const { ready, reason } = useSettings();
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [pasted, setPasted] = useState('');
  const [stage, setStage] = useState<'setup' | 'level'>('setup');
  const [course, setCourse] = useState<Course | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const upload = async () => {
    if (!title.trim()) { setError('Give your course a title first.'); return; }
    if (!files.length && !pasted.trim()) { setError('Attach at least one file or paste some course text.'); return; }
    if (!ready) { setError(reason); return; }
    setError(''); setBusy(true);
    try {
      setStatus('Extracting text from your material…');
      const parsed = await api.parseFiles(files, pasted.trim());
      if (!parsed.chunks.length) throw new Error('No readable text was found in those files. Try pasting the text instead.');

      setCourse({
        id: newId('course'), title: title.trim(), level: 'beginner', phase: 'planning',
        objective: '', outcomes: [], steps: [], currentStep: 0, board: [],
        chunks: parsed.chunks, messages: [],
        fileCount: parsed.sources.length, chunkCount: parsed.chunks.length,
        createdAt: Date.now(), updatedAt: Date.now(),
      });
      setStage('level');
    } catch (e) {
      setError((e as Error).message || 'Could not read those files.');
    } finally { setBusy(false); setStatus(''); }
  };

  const build = async (level: Level) => {
    if (!course) return;
    setBusy(true); setError('');
    try {
      // Every part of the documents is read carefully, in order, before the course is designed.
      const notes = await api.read(course.title, course.chunks, (done, total) => setStatus(`Reading part ${done} of ${total}…`));
      setStatus('Writing the course brief…');
      // The brief is a nice-to-have: if it fails, the course still works without it.
      const brief = await api.brief(course.title, notes).catch(() => null);
      setStatus('Designing your personalized plan…');
      const plan = await api.plan(course.title, level, notes, brief);
      let board: BoardNode[] = [...plan.board];
      let messages = [teacherMessage(plan.intro, 'plan')];

      setStatus('Writing the first step on the board…');
      const first = plan.steps[0];
      if (first) {
        const taught = await api.teach({
          level, stepTitle: first.title, stepGoal: first.goal, stepIndex: 1,
          totalSteps: plan.steps.length, previousSteps: [], chunks: course.chunks, sections: first.sections ?? [], brief,
        });
        board = [...board, ...taught.nodes];
        messages = [...messages, teacherMessage(taught.intro, 'teach')];
      }
      onCreated({
        ...course, title: plan.title, level, phase: 'teaching',
        objective: plan.objective, outcomes: plan.outcomes, steps: plan.steps,
        currentStep: 0, board, messages, brief: brief || undefined, updatedAt: Date.now(),
      });
    } catch (e) {
      setError((e as Error).message || 'Could not build the plan. Check your model settings.');
    } finally { setBusy(false); setStatus(''); }
  };

  return (
    <div className="modal-backdrop" onClick={busy ? undefined : onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{stage === 'setup' ? 'Start a new course' : 'How should I teach you?'}</h2>
          <button className="icon-btn" onClick={onClose} disabled={busy}>×</button>
        </div>

        {stage === 'setup' ? <>
          <label>Course title</label>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Linear Algebra, Photosynthesis, French grammar…" disabled={busy} />

          <label>Course files <span className="muted small">(PDF, DOCX, TXT, MD — 1 or many)</span></label>
          <div className="dropzone" onClick={() => inputRef.current?.click()}>
            <input ref={inputRef} type="file" multiple accept=".pdf,.docx,.txt,.md,.markdown,.csv" hidden
              onChange={(e) => setFiles(Array.from(e.target.files || []))} />
            <div className="drop-icon">📎</div>
            <p>{files.length ? `${files.length} file${files.length > 1 ? 's' : ''} selected` : 'Click to choose files'}</p>
            <p className="muted small">or paste course text below</p>
          </div>
          {files.length > 0 && <ul className="file-list">{files.map((f, i) => <li key={i}>📄 {f.name} <span className="muted">{(f.size / 1024).toFixed(0)} KB</span></li>)}</ul>}

          <label>Or paste text</label>
          <textarea rows={4} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste notes, a syllabus, a chapter…" disabled={busy} />

          {error && <p className="error">⚠ {error}</p>}
          {status && <p className="status">⏳ {status}</p>}
          {!ready && <p className="warn">⚙️ {reason} — open Settings first.</p>}
          <div className="modal-actions">
            <button className="btn" onClick={onClose} disabled={busy}>Cancel</button>
            <button className="btn btn-primary" onClick={upload} disabled={busy}>Read my files →</button>
          </div>
        </> : <>
          <p className="muted">I found <strong>{course?.chunkCount} chunks</strong> of course material. Now choose how deep we go.</p>
          <div className="level-grid">
            {LEVELS.map((l) => <button key={l.id} className="level-card" onClick={() => build(l.id)} disabled={busy}>
              <span className="level-emoji">{l.emoji}</span>
              <strong>{l.title}</strong>
              <span className="muted small">{l.desc}</span>
            </button>)}
          </div>
          {error && <p className="error">⚠ {error}</p>}
          {status && <p className="status">⏳ {status}</p>}
          <div className="modal-actions"><button className="btn" onClick={onClose} disabled={busy}>Later</button></div>
        </>}
      </div>
    </div>
  );
}
