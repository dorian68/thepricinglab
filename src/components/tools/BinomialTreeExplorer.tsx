import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import './InstrumentExplorers.css';

const fmt = (value: number, digits = 4) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
export default function BinomialTreeExplorer({ result, embedded = false }: { result: any; embedded?: boolean }) {
  const nodes = useMemo(() => [...result.tree.nodes].sort((a: any, b: any) => a.step - b.step || a.upMoves - b.upMoves), [result]);
  const [selectedKey, setSelectedKey] = useState('0-0');
  const [start, setStart] = useState(0);
  const diagramRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(780);
  const height = embedded ? 330 : 360;
  useEffect(() => {
    if (!diagramRef.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(Math.max(580, entry.contentRect.width)); });
    observer.observe(diagramRef.current);
    return () => observer.disconnect();
  }, []);
  const id = useId();
  const selected = nodes.find(node => `${node.step}-${node.upMoves}` === selectedKey) || nodes[0];
  const end = Math.min(result.tree.displayDepth, start + 3);
  const visible = nodes.filter(node => node.step >= start && node.step <= end);
  const positions = new Map(visible.map(node => [`${node.step}-${node.upMoves}`, { x: 52 + (node.step - start) / Math.max(1, end - start) * (width - 164), y: height / 2 + (node.step - 2 * node.upMoves) / Math.max(1, end) * (height / 2 - 45) }]));
  const probability = result.model.riskNeutralUpProbability;
  const select = (node: any) => setSelectedKey(`${node.step}-${node.upMoves}`);
  return <section className={'qe-instrument qe-tree' + (embedded ? ' qe-instrument--embedded' : '')} aria-label={embedded ? 'CRR lattice exploration' : undefined} aria-labelledby={embedded ? undefined : id} data-binomial-tree-explorer="true">
    <header className="qe-instrument__heading">{!embedded && <div><p>The exercise decision</p><h2 id={id}>A tree of <em>possible values.</em></h2></div>}<div className="qe-instrument__headline-value"><span>Root option value · {result.input.currency} / unit</span><strong>{fmt(result.valuation.pricePerUnit, 6)}</strong></div>{embedded && <p>{result.input.exerciseStyle} {result.input.optionType} · {result.input.steps} steps · measure Q · ACT/365F</p>}</header>
    <div className="qe-tree__controls"><label>Retained window<select aria-label="Lattice window start" value={start} onChange={event => setStart(Number(event.target.value))}>{Array.from({ length: Math.max(1, result.tree.displayDepth - 2) }, (_, index) => <option key={index} value={index}>Levels {index}–{Math.min(index + 3, result.tree.displayDepth)}</option>)}</select></label><label>Selected node<select aria-label="Selected lattice node" value={`${selected.step}-${selected.upMoves}`} onChange={event => { setSelectedKey(event.target.value); const node = nodes.find(item => `${item.step}-${item.upMoves}` === event.target.value); if (node.step < start || node.step > end) setStart(Math.max(0, Math.min(node.step - 1, result.tree.displayDepth - 3))); }}>{nodes.map(node => <option value={`${node.step}-${node.upMoves}`} key={`${node.step}-${node.upMoves}`}>Step {node.step} · {node.upMoves} up · S {fmt(node.spot, 2)}</option>)}</select></label></div>
    <div ref={diagramRef} className="qe-tree__diagram" role="region" aria-label="Interactive retained CRR lattice" tabIndex={0}><svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label={`Actual CRR nodes at retained levels ${start} to ${end}`}>
      {visible.flatMap(node => {
        const from = positions.get(`${node.step}-${node.upMoves}`)!;
        return [node.upMoves, node.upMoves + 1].map(upMoves => { const to = positions.get(`${node.step + 1}-${upMoves}`); return to ? <line key={`${node.step}-${node.upMoves}-${upMoves}`} x1={from.x} x2={to.x} y1={from.y} y2={to.y} className="qe-tree__branch"/> : null; });
      })}
      {visible.map(node => { const position = positions.get(`${node.step}-${node.upMoves}`)!; const active = selected === node; return <g key={`${node.step}-${node.upMoves}`} className={'qe-tree__node' + (active ? ' is-selected' : '') + (node.exercise ? ' is-exercise' : '')} role="button" tabIndex={0} aria-pressed={active} aria-label={`S ${fmt(node.spot, 2)}V ${fmt(node.value, 3)}. Step ${node.step}, ${node.upMoves} up moves, ${node.exercise ? 'exercise' : 'hold'}`} onClick={() => select(node)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(node); } }}>
        <circle cx={position.x} cy={position.y} r={active ? 9 : 6}/><text x={position.x + 14} y={position.y - 5}>S {fmt(node.spot, 2)}</text><text x={position.x + 14} y={position.y + 11} className="qe-tree__node-value">V {fmt(node.value, 3)}</text>
      </g>; })}
      {Array.from({ length: end - start + 1 }, (_, index) => <text key={index} x={52 + index / Math.max(1, end - start) * (width - 164)} y={height - 10} textAnchor="middle">Step {start + index}</text>)}
    </svg></div>
    <div className="qe-tree__legend"><span>○ Hold / terminal</span><span className="is-exercise">● Early exercise</span><span>Highlighted: selected node</span><span>{probability === null ? 'Deterministic limit · no branch probabilities' : `Q up ${fmt(probability, 6)} · Q down ${fmt(1 - probability, 6)}`}</span></div>
    <section className="qe-instrument__detail" aria-label="Selected node evidence" aria-live="polite"><div><p>Step {selected.step} · {selected.upMoves} up moves · {fmt(selected.step * result.model.timeStepYears, 6)} years</p><h3>{selected.continuation === null ? 'Terminal payoff.' : selected.exercise ? 'Exercise beats continuation.' : 'Keep the option alive.'}</h3></div><dl><div><dt>Stock</dt><dd data-selected-node-spot={selected.spot}>{fmt(selected.spot, 6)}</dd></div><div><dt>Intrinsic</dt><dd>{fmt(selected.intrinsic, 6)}</dd></div><div><dt>Continuation</dt><dd>{selected.continuation === null ? 'Terminal' : fmt(selected.continuation, 6)}</dd></div><div><dt>Option value</dt><dd data-selected-node-value={selected.value}>{fmt(selected.value, 6)}</dd></div></dl></section>
    <p className="qe-instrument__note">The tree shows actual retained node evidence, not a smaller repricing of the contract. The {result.input.steps}-step valuation is unchanged. The engine retains levels 0–{result.tree.displayDepth}; this local window moves only within those levels. The complete exercise frontier, convergence and node table remain below. {result.input.exerciseStyle === 'european' ? 'European nodes cannot exercise before maturity.' : 'American value compares intrinsic with discounted Q-continuation.'}</p>
  </section>;
}
