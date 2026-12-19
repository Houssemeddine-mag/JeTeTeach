import { ReactNode } from 'react';

/**
 * Tiny flowchart renderer for the simple Mermaid graphs the teacher emits:
 *   flowchart LR; A[Idea] --> B[Result]; B --> C{Done}
 * Keeps the app lightweight — no heavy Mermaid bundle.
 */
export function Diagram({ source, caption }: { source: string; caption?: string }) {
  const parsed = parse(source);
  return (
    <div className="diagram-wrap">
      {parsed ? (
        <div className={`diagram ${parsed.direction === 'TB' ? 'vertical' : ''}`}>
          {parsed.chain.map((label, i) => (
            <span key={i} className="diagram-item">
              <span className="diagram-box">{label}</span>
              {i < parsed.chain.length - 1 && <span className="diagram-arrow">→</span>}
            </span>
          ))}
        </div>
      ) : (
        <pre className="diagram-source">{source}</pre>
      )}
      {caption && <p className="diagram-caption">{caption}</p>}
    </div>
  );
}

function parse(source: string): { direction: string; chain: string[] } | null {
  if (!source) return null;
  const lines = source.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
  const dirLine = lines.find((l) => /^flowchart|^graph/i.test(l));
  const direction = /TB|TD/i.test(dirLine || '') ? 'TB' : 'LR';
  const edges = lines.filter((l) => l.includes('-->') || l.includes('---'));
  if (!edges.length) return null;

  const labels = new Map<string, string>();
  const order: string[] = [];
  for (const line of lines) {
    const def = line.match(/^\s*([A-Za-z0-9_]+)\s*[\[({]([^\]})]+)[\])}]?/);
    if (def && !line.includes('--')) {
      labels.set(def[1], def[2]);
      if (!order.includes(def[1])) order.push(def[1]);
    }
  }
  const chain: string[] = [];
  for (const line of edges) {
    const ids = line.split(/-->|---/).map((s) => s.trim().split(/[\[({]/)[0]).filter(Boolean);
    for (const id of ids) {
      if (!chain.includes(id) || chain.length === 0) {
        if (!chain.includes(id)) chain.push(id);
      }
    }
  }
  if (!chain.length) return null;
  return { direction, chain: chain.map((id) => labels.get(id) || id) };
}

export function renderDiagram(source: string): ReactNode { return <Diagram source={source} />; }
