import { useEffect, useRef, useState } from 'react';
import { BoardNode } from '../types';
import { Markdown } from './Markdown';
import { Diagram } from './Diagram';

interface Props {
  node: BoardNode;
  zoom: number;
  onMove: (id: string, x: number, y: number) => void;
  onAdvance: () => void;
  onEditSticky: (id: string, text: string) => void;
  onDelete: (id: string) => void;
  onSize: (id: string, w: number, h: number) => void;
}

export function NodeCard({ node, zoom, onMove, onAdvance, onEditSticky, onDelete, onSize }: Props) {
  const [pos, setPos] = useState({ x: node.x, y: node.y });
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [showSolution, setShowSolution] = useState(false);

  useEffect(() => setPos({ x: node.x, y: node.y }), [node.x, node.y]);

  // Reports the real size so connectors and placement use measured heights, not guesses.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const report = () => onSize(node.id, el.offsetWidth, el.offsetHeight);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [node.id]);

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, textarea, a')) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    setPos({
      x: node.x + (e.clientX - drag.current.x) / zoom,
      y: node.y + (e.clientY - drag.current.y) / zoom,
    });
  };
  const onPointerUp = () => {
    if (!drag.current) return;
    drag.current = null;
    if (Math.abs(pos.x - node.x) + Math.abs(pos.y - node.y) > 3) onMove(node.id, Math.round(pos.x), Math.round(pos.y));
    else setPos({ x: node.x, y: node.y });
  };

  // Lesson content is written straight on the board; only interactive or personal cards keep a box.
  const bare = node.type === 'quiz' || node.type === 'exercise' || node.type === 'sticky' ? '' : 'bare';
  const ink = node.color ? `ink-${node.color} has-ink` : '';
  const cardClass = `board-card card-${node.type} ${bare} ${ink} ${node.tone ? `tone-${node.tone}` : ''}`;
  return (
    <div ref={root} className={cardClass} style={{ left: pos.x, top: pos.y }} onPointerDown={(e) => e.stopPropagation()}>
      <div className="card-grip" onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}>
        <span className="card-type">{typeLabel(node.type)}</span>
        <span className="card-dots">⠿</span>
      </div>
      <div className="card-body">
        {node.title && <h3 className="card-title">{node.title}</h3>}

        {node.type === 'plan' && node.steps && node.steps.length > 0 && (
          <ol className="plan-list">
            {node.steps.map((s, i) => <li key={i}><strong>{s.title}</strong>{s.description && <span> — {s.description}</span>}</li>)}
          </ol>
        )}

        {node.type === 'objective' && node.items && node.items.length > 0 && (
          <ul className="item-list">
            {node.items.map((it, i) => <li key={i}><span className="tick">✓</span><span>{it}</span></li>)}
          </ul>
        )}

        {node.bullets && node.bullets.length > 0 && (
          <ul className="bullet-list">{node.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>
        )}

        {node.text && node.type !== 'quiz' && node.type !== 'exercise' && (
          node.type === 'sticky'
            ? <textarea className="sticky-input" value={node.text} onChange={(e) => onEditSticky(node.id, e.target.value)} rows={4} />
            : <Markdown text={node.text} className="card-text" />
        )}

        {node.type === 'diagram' && node.mermaid && <Diagram source={node.mermaid} caption={node.text} />}

        {node.type === 'checkpoint' && (
          <button className="btn btn-small btn-primary" onClick={onAdvance}>Continue →</button>
        )}

        {node.type === 'quiz' && node.options && node.options.length > 0 && (
          <div className="quiz-options">
            {node.options.map((opt, i) => {
              const state = picked === null ? '' : i === node.answer ? 'correct' : i === picked ? 'wrong' : 'muted';
              return <button key={i} className={`quiz-option ${state}`} onClick={() => setPicked(i)} disabled={picked !== null}>
                <span className="opt-letter">{String.fromCharCode(65 + i)}</span>{opt}
              </button>;
            })}
            {picked !== null && node.explanation && <p className="quiz-explanation">💡 {node.explanation}</p>}
          </div>
        )}

        {node.type === 'exercise' && (
          <div className="exercise-actions">
            {node.bullets?.[0] && <button className="btn btn-tiny" onClick={() => setShowHint(!showHint)}>{showHint ? 'Hide hint' : '💡 Hint'}</button>}
            <button className="btn btn-tiny" onClick={() => setShowSolution(!showSolution)}>{showSolution ? 'Hide solution' : '✓ Solution'}</button>
            {showHint && node.bullets?.[0] && <p className="ex-hint">{node.bullets[0]}</p>}
            {showSolution && <Markdown text={node.explanation || ''} className="ex-solution" />}
          </div>
        )}

        {node.meta && node.type !== 'quiz' && node.type !== 'exercise' && <p className="card-meta">{node.meta}</p>}
      </div>
      {node.type === 'sticky' && (
        <button className="card-delete" title="Delete note" onClick={() => onDelete(node.id)}>×</button>
      )}
    </div>
  );
}

function typeLabel(type: BoardNode['type']): string {
  const labels: Record<BoardNode['type'], string> = {
    title: 'TITLE', objective: 'GOAL', plan: 'PLAN', note: 'NOTE', example: 'EXAMPLE',
    diagram: 'DIAGRAM', callout: 'TIP', checkpoint: 'CHECKPOINT', quiz: 'QCM',
    exercise: 'EXERCISE', sticky: 'MY NOTE',
  };
  return labels[type] || type.toUpperCase();
}
