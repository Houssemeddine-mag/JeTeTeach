import { useRef, useState } from 'react';
import { extractText } from '../lib/rag';

export function ExercisesDialog({ onClose, onGenerate }: { onClose: () => void; onGenerate: (worksheetText: string) => void }) {
  const [mode, setMode] = useState<'choose' | 'paste'>('choose');
  const [text, setText] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const readFile = async (file: File) => {
    try {
      setText(await extractText(file));
    } catch {
      setText(`(Attached: ${file.name} — could not read it. Please paste its text below so I can copy the style.)`);
    }
    setMode('paste');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal modal-small" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2>Practice exercises ✏️</h2><button className="icon-btn" onClick={onClose}>×</button></div>
        {mode === 'choose' ? <>
          <p>Did you work on TDs / workshops for this course?</p>
          <div className="choice-grid">
            <button className="choice-card" onClick={() => setMode('paste')}>
              <span className="level-emoji">📄</span><strong>Yes, I have TDs</strong>
              <span className="muted small">I'll create exercises that look just like yours.</span>
            </button>
            <button className="choice-card" onClick={() => onGenerate('')}>
              <span className="level-emoji">🌐</span><strong>No, search online</strong>
              <span className="muted small">I'll find and adapt practice exercises for this topic.</span>
            </button>
          </div>
        </> : <>
          <p>Paste the text of your TDs / workshops (or attach a .txt/.md file). I'll mirror their style and difficulty.</p>
          <input ref={fileRef} type="file" hidden accept=".txt,.md,.markdown,.csv,.pdf,.docx"
            onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])} />
          <button className="btn btn-small" onClick={() => fileRef.current?.click()}>📎 Attach a text file</button>
          <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste your TD / workshop questions here…" />
          <div className="modal-actions">
            <button className="btn" onClick={() => setMode('choose')}>Back</button>
            <button className="btn btn-primary" disabled={!text.trim()} onClick={() => onGenerate(text.trim())}>Generate alike exercises →</button>
          </div>
        </>}
      </div>
    </div>
  );
}
