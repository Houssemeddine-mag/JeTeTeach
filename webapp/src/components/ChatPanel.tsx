import { useEffect, useRef, useState } from 'react';
import { ChatMsg, Phase } from '../types';

interface Props {
  messages: ChatMsg[];
  busy: boolean;
  busyLabel: string;
  phase: Phase;
  onAsk: (question: string) => void;
  onAdvance: () => void;
  onQuiz: () => void;
  onExercises: () => void;
  pendingCards: number;
}

export function ChatPanel({ messages, busy, busyLabel, phase, onAsk, onAdvance, onQuiz, onExercises, pendingCards }: Props) {
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages.length, busy]);

  const send = () => {
    const q = text.trim();
    if (!q || busy) return;
    onAsk(q);
    setText('');
  };

  return (
    <aside className="chat-panel">
      <div className="chat-head">
        <div className="teacher-avatar">JT</div>
        <div>
          <strong>JeTeTeach</strong>
          <span className="chat-status"><span className="dot" /> Your patient teacher</span>
        </div>
      </div>

      <div className="chat-messages">
        {!messages.length && (
          <div className="chat-welcome">
            Hi! I'm here to teach you step by step. Ask me anything — there's no such thing as a silly question. 😊
          </div>
        )}
        {messages.map((m) => (
          <div key={m.id} className={`bubble ${m.role} ${m.kind}`}>
            {m.text.split('\n').map((line, i) => <p key={i}>{line || '\u00a0'}</p>)}
          </div>
        ))}
        {busy && <div className="bubble teacher thinking"><span className="typing"><i /><i /><i /></span> {busyLabel}</div>}
        <div ref={endRef} />
      </div>

      <div className="quick-actions">
        <button onClick={onAdvance} disabled={busy || phase !== 'teaching'}>
          {pendingCards > 0 ? `✏️ Draw next card (${pendingCards} left)` : 'Ready, next point →'}
        </button>
        <button onClick={onQuiz} disabled={busy}>Generate QCM</button>
        <button onClick={onExercises} disabled={busy}>Exercises / TD</button>
      </div>

      <div className="chat-input">
        <textarea
          placeholder="Ask a question about this step…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
          rows={2}
        />
        <button className="btn btn-primary" onClick={send} disabled={busy || !text.trim()}>Send</button>
      </div>
    </aside>
  );
}
