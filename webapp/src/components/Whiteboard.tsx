import { useEffect, useRef, useState } from 'react';
import { BoardNode, Course } from '../types';
import { estimateHeight } from '../lib/board';
import { NodeCard } from './NodeCard';

const INK: Record<string, string> = { blue: '#3b6fd8', red: '#e0523f', green: '#2fb984', amber: '#e09a12', violet: '#8b5cf6' };

interface Props {
  course: Course;
  nodes: BoardNode[];
  busy: boolean;
  onMoveNode: (id: string, x: number, y: number) => void;
  onAddSticky: (node: BoardNode) => void;
  onEditSticky: (id: string, text: string) => void;
  onDeleteNode: (id: string) => void;
  onAdvance: () => void;
  onQuiz: () => void;
  onExercises: () => void;
  pendingCards: number;
  focusId: string | null;
  playing: boolean;
  onTogglePlay: () => void;
}

export function Whiteboard({
  course, nodes, busy, onMoveNode, onAddSticky, onEditSticky, onDeleteNode, onAdvance, onQuiz, onExercises,
  pendingCards, focusId, playing, onTogglePlay,
}: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const [pan, setPan] = useState({ x: 30, y: 30 });
  const [zoom, setZoom] = useState(1);
  const [panning, setPanning] = useState(false);
  const panStart = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const [stickyOpen, setStickyOpen] = useState(false);
  const [stickyText, setStickyText] = useState('');
  // Measured card sizes (id -> w/h), so connectors meet the real card edges.
  const [sizes, setSizes] = useState<Record<string, { w: number; h: number }>>({});
  const onSize = (id: string, w: number, h: number) =>
    setSizes((prev) => (prev[id]?.w === w && prev[id]?.h === h ? prev : { ...prev, [id]: { w, h } }));
  // Cards the teacher has not drawn yet stay off the board.
  const shown = nodes.filter((n) => !n.hidden);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const box = (n: BoardNode) => ({ w: sizes[n.id]?.w ?? 400, h: sizes[n.id]?.h ?? estimateHeight(n) });
  // Mind-map / roadmap connectors: parent bottom-centre to child top-centre, in the child's ink colour.
  const links = shown.flatMap((child) => {
    const parent = child.parentId ? byId.get(child.parentId) : undefined;
    if (!parent || parent.hidden) return [];
    const p = box(parent);
    const c = box(child);
    const x1 = parent.x + p.w / 2, y1 = parent.y + p.h + 6;
    const x2 = child.x + c.w / 2, y2 = child.y - 6;
    const mid = (y1 + y2) / 2;
    return [{ id: child.id, color: INK[child.color || 'blue'], d: `M ${x1} ${y1} C ${x1} ${mid}, ${x2} ${mid}, ${x2} ${y2}` }];
  });

  // Glide the camera to the card that was just drawn.
  useEffect(() => {
    if (!focusId) return;
    const node = nodes.find((n) => n.id === focusId);
    if (!node) return;
    const w = viewport.current?.clientWidth || 1000;
    const h = viewport.current?.clientHeight || 700;
    setPan({ x: w / 2 - (node.x + 190) * zoom, y: h / 2 - (node.y + 120) * zoom });
  }, [focusId]);

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    setZoom((z) => Math.min(1.8, Math.max(0.45, z * factor)));
  };

  const onBgDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('.board-card, .board-toolbar, .step-rail')) return;
    setPanning(true);
    panStart.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onBgMove = (e: React.PointerEvent) => {
    if (!panning || !panStart.current) return;
    setPan({
      x: panStart.current.px + (e.clientX - panStart.current.x),
      y: panStart.current.py + (e.clientY - panStart.current.y),
    });
  };
  const onBgUp = () => { setPanning(false); panStart.current = null; };

  const fit = () => {
    if (!shown.length) { setPan({ x: 30, y: 30 }); setZoom(1); return; }
    const minX = Math.min(...shown.map((n) => n.x));
    const minY = Math.min(...shown.map((n) => n.y));
    const maxX = Math.max(...shown.map((n) => n.x + 400));
    const maxY = Math.max(...shown.map((n) => n.y + 300));
    const w = viewport.current?.clientWidth || 1000;
    const h = viewport.current?.clientHeight || 700;
    const z = Math.min(1.2, Math.max(0.45, Math.min((w - 80) / (maxX - minX), (h - 80) / (maxY - minY))));
    setZoom(z);
    setPan({ x: 40 - minX * z, y: 40 - minY * z });
  };

  const addSticky = () => {
    const w = viewport.current?.clientWidth || 1000;
    const h = viewport.current?.clientHeight || 700;
    const x = Math.round((w / 2 - pan.x) / zoom - 180);
    const y = Math.round((h / 2 - pan.y) / zoom - 100);
    onAddSticky({
      id: `sticky_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type: 'sticky', x, y, title: 'My note', text: stickyText.trim() || 'Type your note here…', tone: 'info',
    });
    setStickyText('');
    setStickyOpen(false);
  };

  const current = course.steps[course.currentStep];
  return (
    <div className="whiteboard">
      <div className="board-toolbar">
        <button className="tool" onClick={() => setZoom((z) => Math.max(0.45, z - 0.1))} title="Zoom out">−</button>
        <span className="zoom-label">{Math.round(zoom * 100)}%</span>
        <button className="tool" onClick={() => setZoom((z) => Math.min(1.8, z + 0.1))} title="Zoom in">+</button>
        <button className="tool tool-wide" onClick={onTogglePlay} disabled={course.phase !== 'teaching'} title="Let the teacher draw the lesson by itself">
          {playing ? '⏸ Pause' : '▶ Play lesson'}
        </button>
        <button className="tool tool-wide" onClick={fit} title="Fit all cards">Fit</button>
        <span className="tool-sep" />
        <button className="tool tool-wide" onClick={() => setStickyOpen(!stickyOpen)} title="Add a sticky note">＋ Note</button>
        <span className="tool-sep" />
        <button className="tool tool-wide" onClick={onAdvance} disabled={busy || course.phase !== 'teaching'}>
          {pendingCards > 0 ? `✏️ Draw next card (${pendingCards} left)` : 'Next point →'}
        </button>
        <button className="tool tool-wide" onClick={onQuiz} disabled={busy || course.steps.length === 0}>QCM</button>
        <button className="tool tool-wide" onClick={onExercises} disabled={busy || course.steps.length === 0}>Exercises</button>
      </div>

      {stickyOpen && (
        <div className="sticky-compose">
          <textarea autoFocus placeholder="Write a note to pin on the board…" value={stickyText} onChange={(e) => setStickyText(e.target.value)} />
          <button className="btn btn-small btn-primary" onClick={addSticky}>Pin it</button>
          <button className="btn btn-small" onClick={() => setStickyOpen(false)}>Cancel</button>
        </div>
      )}

      {course.steps.length > 0 && (
        <div className="step-rail">
          <span className="step-rail-label">Our path</span>
          {course.steps.map((s, i) => (
            <span key={s.id} className={`step-pill ${s.status} ${i === course.currentStep ? 'active' : ''}`} title={s.goal}>
              {i + 1}. {s.title}
            </span>
          ))}
          {course.phase !== 'teaching' && current && <span className="step-pill done">✓ Course taught</span>}
        </div>
      )}

      <div
        ref={viewport}
        className={`board-viewport ${panning ? 'panning' : ''}`}
        onWheel={onWheel}
        onPointerDown={onBgDown}
        onPointerMove={onBgMove}
        onPointerUp={onBgUp}
        onPointerCancel={onBgUp}
      >
        <div
          className="board-world"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transition: panning ? 'none' : 'transform 0.5s ease',
          }}
        >
          <svg className="board-links" width="1" height="1" aria-hidden="true">
            {links.map((l) => (
              <path key={l.id} className="board-line" pathLength={1} d={l.d} stroke={l.color} />
            ))}
          </svg>
          {shown.map((node) => (
            <NodeCard
              key={node.id}
              node={node}
              zoom={zoom}
              onMove={onMoveNode}
              onAdvance={onAdvance}
              onEditSticky={onEditSticky}
              onDelete={onDeleteNode}
              onSize={onSize}
            />
          ))}
          {!shown.length && (
            <div className="board-empty">
              <div className="empty-icon">✏️</div>
              <h2>Your whiteboard is ready</h2>
              <p>Attach your course files, pick a level, and I'll draw the plan right here.</p>
            </div>
          )}
        </div>
      </div>

      <div className="board-hint">Drag cards to rearrange · Drag the background to pan · Scroll to zoom</div>
    </div>
  );
}
