import { CSSProperties, KeyboardEvent, useMemo, useState } from 'react';
import { Button } from '@ui5/webcomponents-react/Button';
import { useI18n } from '../../lib/i18n';

/**
 * Darstellung eines Ablaufs im Stil von sap.suite.ui.commons.ProcessFlow (SAPUI5 ist nicht Teil der UI5 Web Components):
 * Spalten (Lanes) mit rundem Kopf und Fortschrittsring, Knoten mit Titel, Zusatzzeilen und farbigem Status,
 * Verbindungen als Linien mit Pfeil, Zoom. Reine Anzeige; Aenderungen laufen ueber onNodePress/onLanePress.
 */
export type FlowNodeState = 'Positive' | 'Negative' | 'Critical' | 'Neutral' | 'Planned';

export interface FlowLane {
  id: string;
  label: string;
  /** Kurztext im Kreis (z. B. Nummer oder Schluessel) */
  icon: string;
  /** Anteil erledigt (0..1) fuer den Ring; ohne Angabe kein Ring */
  progress?: number;
}
export interface FlowNode {
  id: string;
  laneId: string;
  title: string;
  texts: string[];
  state: FlowNodeState;
  stateText: string;
  /** Nachfolger (IDs) */
  children: string[];
  /** z. B. deaktivierte Tasks */
  muted?: boolean;
}

export const STATE_COLOR: Record<FlowNodeState, string> = {
  Positive: '#256f3a',
  Negative: '#aa0808',
  Critical: '#e76500',
  Neutral: '#556b82',
  Planned: '#556b82',
};

const LANE_W = 236;
const NODE_W = 196;
const NODE_H = 104;
const ROW_GAP = 22;
const HEADER_H = 92;
const PAD = 16;

interface Placed {
  node: FlowNode;
  lane: number;
  row: number;
  x: number;
  y: number;
}

/** Zeilen je Knoten: moeglichst auf der Hoehe des Vorgaengers, in der Spalte die erste freie Zeile darunter. */
export function layoutFlow(lanes: FlowLane[], nodes: FlowNode[]): Placed[] {
  const laneIndex = new Map(lanes.map((l, i) => [l.id, i]));
  const parents = new Map<string, string[]>();
  for (const n of nodes) for (const c of n.children) parents.set(c, [...(parents.get(c) ?? []), n.id]);
  const placed = new Map<string, Placed>();
  const used = new Map<number, Set<number>>();
  for (const n of nodes) {
    const lane = laneIndex.get(n.laneId);
    if (lane === undefined) continue;
    let want = 0;
    for (const p of parents.get(n.id) ?? []) {
      const pp = placed.get(p);
      if (!pp) continue;
      want = Math.max(want, pp.lane === lane ? pp.row + 1 : pp.lane < lane ? pp.row : 0);
    }
    const taken = used.get(lane) ?? new Set<number>();
    let row = want;
    while (taken.has(row)) row++;
    taken.add(row);
    used.set(lane, taken);
    placed.set(n.id, { node: n, lane, row, x: PAD + lane * LANE_W + (LANE_W - NODE_W) / 2, y: HEADER_H + row * (NODE_H + ROW_GAP) });
  }
  return [...placed.values()];
}

/** Linie von a nach b: nach rechts mit Knick in der Luecke zwischen den Spalten, in derselben Spalte nach unten, rueckwaerts gestrichelt im Bogen. */
function connector(a: Placed, b: Placed): { d: string; back: boolean } {
  if (b.lane > a.lane) {
    const sx = a.x + NODE_W;
    const sy = a.y + NODE_H / 2;
    const tx = b.x;
    const ty = b.y + NODE_H / 2;
    const mx = tx - (LANE_W - NODE_W) / 2;
    return { d: `M${sx},${sy} H${mx} V${ty} H${tx - 2}`, back: false };
  }
  if (b.lane === a.lane && b.row > a.row) {
    const x = a.x + NODE_W / 2;
    return { d: `M${x},${a.y + NODE_H} V${b.y - 2}`, back: false };
  }
  // rueckwaerts (z. B. Korrekturschleife): Bogen ueber den Knoten
  const sx = a.x + NODE_W / 2;
  const sy = a.y;
  const tx = b.x + NODE_W / 2;
  const ty = b.y;
  const top = Math.min(sy, ty) - 36;
  return { d: `M${sx},${sy} C${sx},${top} ${tx},${top} ${tx},${ty - 2}`, back: true };
}

function LaneHeader({ lane, index, last, onPress }: { lane: FlowLane; index: number; last: boolean; onPress?: () => void }) {
  const ring = lane.progress === undefined ? '#d9d9d9' : `conic-gradient(#256f3a ${Math.round(lane.progress * 360)}deg, #d9d9d9 0)`;
  const left = PAD + index * LANE_W;
  return (
    <div style={{ position: 'absolute', left, top: 0, width: LANE_W, height: HEADER_H, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
      {!last && <div style={{ position: 'absolute', top: 26, left: LANE_W / 2 + 30, width: LANE_W - 60, borderTop: '2px solid #d9d9d9' }} />}
      <button
        type="button"
        onClick={onPress}
        disabled={!onPress}
        title={lane.progress === undefined ? lane.label : `${lane.label}: ${Math.round(lane.progress * 100)} %`}
        style={{ width: 52, height: 52, borderRadius: '50%', background: ring, border: 'none', padding: 4, cursor: onPress ? 'pointer' : 'default' }}
      >
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%', borderRadius: '50%', background: '#fff', color: '#0a6ed1', fontWeight: 700, fontSize: 12 }}>
          {lane.icon}
        </span>
      </button>
      <span style={{ fontSize: 13, fontWeight: 600, color: '#32363a', textAlign: 'center', maxWidth: LANE_W - 16 }}>{lane.label}</span>
    </div>
  );
}

function NodeCard({ p, selected, onPress }: { p: Placed; selected: boolean; onPress?: () => void }) {
  const n = p.node;
  const color = STATE_COLOR[n.state];
  const style: CSSProperties = {
    position: 'absolute',
    left: p.x,
    top: p.y,
    width: NODE_W,
    height: NODE_H,
    boxSizing: 'border-box',
    background: '#fff',
    border: `1px ${n.state === 'Planned' ? 'dashed' : 'solid'} ${n.state === 'Planned' || n.state === 'Neutral' ? '#bfbfbf' : color}`,
    borderRadius: 6,
    boxShadow: selected ? '0 0 0 2px #0a6ed1' : '0 1px 2px rgba(0,0,0,0.12)',
    padding: '6px 8px',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    textAlign: 'left',
    cursor: onPress ? 'pointer' : 'default',
    opacity: n.muted ? 0.5 : 1,
    font: 'inherit',
  };
  const keys = (e: KeyboardEvent) => {
    if (onPress && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      onPress();
    }
  };
  return (
    <div role="button" tabIndex={0} aria-label={`${n.title}: ${n.stateText}`} style={style} onClick={onPress} onKeyDown={keys} title={[n.title, ...n.texts, n.stateText].join('\n')}>
      <span style={{ fontSize: 13, fontWeight: 600, color: '#32363a', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>{n.title}</span>
      {n.texts.map((t, i) => (
        <span key={i} style={{ fontSize: 12, color: '#6a6d70', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {t}
        </span>
      ))}
      <span style={{ marginTop: 'auto', fontSize: 12, fontWeight: 600, color }}>{n.stateText}</span>
    </div>
  );
}

export function ProcessFlow({ lanes, nodes, selectedId, onNodePress, onLanePress, height = 520 }: { lanes: FlowLane[]; nodes: FlowNode[]; selectedId?: string | null; onNodePress?: (id: string) => void; onLanePress?: (id: string) => void; height?: number }) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState(1);
  const placed = useMemo(() => layoutFlow(lanes, nodes), [lanes, nodes]);
  const byId = useMemo(() => new Map(placed.map((p) => [p.node.id, p])), [placed]);
  const rows = placed.reduce((m, p) => Math.max(m, p.row + 1), 1);
  const width = PAD * 2 + Math.max(lanes.length, 1) * LANE_W;
  const totalHeight = HEADER_H + rows * (NODE_H + ROW_GAP) + PAD;
  const lines = placed.flatMap((a) => a.node.children.map((c) => byId.get(c)).filter((b): b is Placed => !!b).map((b) => ({ key: `${a.node.id}-${b.node.id}`, ...connector(a, b) })));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 'none' }}>
      <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
        <Button design="Transparent" tooltip={t('flow.zoomOut')} accessibleName={t('flow.zoomOut')} onClick={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(1)))}>
          −
        </Button>
        <span style={{ minWidth: 44, textAlign: 'center', fontSize: 12 }}>{Math.round(zoom * 100)} %</span>
        <Button design="Transparent" tooltip={t('flow.zoomIn')} accessibleName={t('flow.zoomIn')} onClick={() => setZoom((z) => Math.min(1.6, +(z + 0.1).toFixed(1)))}>
          +
        </Button>
        <Button design="Transparent" onClick={() => setZoom(1)}>
          100 %
        </Button>
      </div>
      <div style={{ overflow: 'auto', height: Math.min(height, Math.ceil(totalHeight * zoom) + 24), border: '1px solid #e5e5e5', borderRadius: 8, background: '#f7f7f7' }}>
        <div style={{ width: width * zoom, height: totalHeight * zoom }}>
          <div style={{ position: 'relative', width, height: totalHeight, transform: `scale(${zoom})`, transformOrigin: '0 0' }}>
            <svg width={width} height={totalHeight} style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }} aria-hidden>
              <defs>
                <marker id="pf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0,0 L10,5 L0,10 z" fill="#8c8c8c" />
                </marker>
              </defs>
              {lines.map((l) => (
                <path key={l.key} d={l.d} fill="none" stroke="#8c8c8c" strokeWidth={1.5} strokeDasharray={l.back ? '5 4' : undefined} markerEnd="url(#pf-arrow)" />
              ))}
            </svg>
            {lanes.map((lane, i) => (
              <LaneHeader key={lane.id} lane={lane} index={i} last={i === lanes.length - 1} onPress={onLanePress ? () => onLanePress(lane.id) : undefined} />
            ))}
            {placed.map((p) => (
              <NodeCard key={p.node.id} p={p} selected={selectedId === p.node.id} onPress={onNodePress ? () => onNodePress(p.node.id) : undefined} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
