import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { analyzePayoffTerminal, PAYOFF_STRATEGY_CONTRACT } from '@/lib/payoffStrategy.mjs';

const fmt = (value: number, digits = 2) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
const colours = ['#7fa6c3', '#d2ad71', '#a798c2', '#72afa3', '#cd91a8'];

export default function PayoffExplorer({ analysis, error, editor, selectedLeg, embedded = false, onSelectLeg }: { analysis: any; error: string | null; editor?: React.ReactNode; selectedLeg: string | null; embedded?: boolean; onSelectLeg?: (id: string) => void }) {
  const [gross, setGross] = useState(false);
  const [legs, setLegs] = useState(false);
  const [inspected, setInspected] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 330 });
  const id = useId();
  useEffect(() => {
    if (!chartRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0 && entry.contentRect.height > 0) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(chartRef.current); return () => observer.disconnect();
  }, []);
  const geometry = useMemo(() => {
    if (!analysis) return null;
    const maxSpot = analysis.curve.at(-1).terminalSpot;
    // Each line is a terminal-engine result with the already declared entry premium.
    // Enlarging this display-only spot window does not change its payoff or premium.
    const contributions = legs ? analysis.legs.map((leg: any) => ({ id: leg.id, points: analyzePayoffTerminal({ ...analysis.input, spot: Math.min(PAYOFF_STRATEGY_CONTRACT.limits.maxSpot, Math.max(analysis.input.spot, maxSpot / 2)), legs: [{ id: leg.id, type: leg.type, side: leg.side, strike: leg.strike, quantity: leg.quantity, premiumSource: 'manual', manualPremium: leg.entryPremium }], gridPoints: 101 }).curve })) : [];
    const visibleValues = analysis.curve.flatMap((point: any) => gross ? [point.terminalPnl, point.grossPayoff] : [point.terminalPnl]);
    contributions.forEach((leg: any) => leg.points.filter((point: any) => point.terminalSpot <= maxSpot).forEach((point: any) => visibleValues.push(point.terminalPnl)));
    const min = Math.min(0, ...visibleValues), max = Math.max(0, ...visibleValues);
    const padding = Math.max((max - min) * .1, 1);
    return { maxSpot, min: min - padding, max: max + padding, contributions };
  }, [analysis, gross, legs]);
  const left = size.width < 400 ? 48 : 65, right = size.width - 15, top = 18, bottom = size.height - 34;
  const x = (spot: number) => left + spot / geometry!.maxSpot * (right - left);
  const y = (value: number) => bottom - (value - geometry!.min) / (geometry!.max - geometry!.min) * (bottom - top);
  const path = (points: any[], key = 'terminalPnl') => points.map((point, index) => `${index ? 'L' : 'M'}${x(point.terminalSpot).toFixed(2)},${y(point[key]).toFixed(2)}`).join(' ');
  const point = analysis ? inspected === null ? analysis.curve.reduce((nearest: any, candidate: any) => Math.abs(candidate.terminalSpot - analysis.input.spot) < Math.abs(nearest.terminalSpot - analysis.input.spot) ? candidate : nearest) : analysis.curve[Math.min(inspected, analysis.curve.length - 1)] : null;
  const keys = (event: React.KeyboardEvent) => {
    if (!analysis) return;
    const index = inspected ?? analysis.curve.indexOf(point);
    if (event.key === 'Escape') setInspected(null);
    else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) { event.preventDefault(); setInspected(event.key === 'Home' ? 0 : event.key === 'End' ? analysis.curve.length - 1 : Math.max(0, Math.min(analysis.curve.length - 1, index + (event.key === 'ArrowRight' ? 1 : -1)))); }
  };
  const selectedPosition = analysis?.legs.find((leg: any) => leg.id === selectedLeg);
  return <section className={'payoff-studio' + (embedded ? ' payoff-studio--embedded' : '')} aria-label={embedded ? 'Terminal strategy construction' : undefined} aria-labelledby={embedded ? undefined : id + '-title'} data-payoff-explorer="true">
    {!embedded && <header className="payoff-studio__heading"><div><p>Payoff Studio</p><h2 id={id + '-title'}>What risk <em>am I actually taking?</em></h2></div><span>European options · terminal P&amp;L</span></header>}
    {embedded && <div className="payoff-studio__positions" role="group" aria-label="Selected payoff position">{analysis?.legs.map((leg: any, index: number) => <button key={leg.id} type="button" aria-pressed={leg.id === selectedLeg} onClick={() => { onSelectLeg?.(leg.id); setLegs(true); }}>{index + 1} · {leg.side} {leg.quantity}× {leg.type} · K {fmt(leg.strike)}</button>)}</div>}
    <div className="payoff-studio__workspace">
      <div className="payoff-studio__visual">
        <div className="payoff-studio__summary"><div><span>Net entry {analysis?.summary.netEntryPremium < 0 ? 'credit' : 'debit'}</span><output aria-label="Studio net entry premium" data-payoff-preview-premium={analysis?.summary.netEntryPremium ?? ''}>{analysis ? fmt(Math.abs(analysis.summary.netEntryPremium)) : '—'}</output><small>{analysis?.input.currency || 'currency'} · quantity × multiplier</small></div><dl><div><dt>Maximum profit</dt><dd>{analysis ? analysis.bounds.maxProfit.kind === 'unlimited' ? 'Unlimited ↑' : fmt(analysis.bounds.maxProfit.amount) : '—'}</dd></div><div><dt>Maximum loss</dt><dd>{analysis ? analysis.bounds.maxLoss.kind === 'unlimited' ? 'Unlimited ↓' : fmt(analysis.bounds.maxLoss.amount) : '—'}</dd></div></dl></div>
        <div className="payoff-studio__layers" role="group" aria-label="Payoff chart layers"><span>Net terminal P&amp;L</span><button type="button" aria-pressed={legs} onClick={() => setLegs(!legs)}>Leg contributions</button><button type="button" aria-pressed={gross} onClick={() => setGross(!gross)}>Gross payoff</button></div>
        <div ref={chartRef} className="payoff-studio__chart" tabIndex={0} role="group" aria-label="Inspect terminal strategy curve" onKeyDown={keys}>
          {analysis && geometry && point ? <svg viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-labelledby={id + '-chart'} onPointerLeave={() => setInspected(null)} onPointerMove={event => { const rect = event.currentTarget.getBoundingClientRect(); const target = Math.max(0, Math.min(geometry.maxSpot, (event.clientX - rect.left - left) / (right - left) * geometry.maxSpot)); let index = 0; analysis.curve.forEach((candidate: any, i: number) => { if (Math.abs(candidate.terminalSpot - target) < Math.abs(analysis.curve[index].terminalSpot - target)) index = i; }); setInspected(index); }}>
            <title id={id + '-chart'}>Aggregate net terminal P&amp;L and individual option contributions</title><desc>Exact European terminal-domain engine. Gains and losses include signed entry premiums. No value before expiry is plotted.</desc>
            <defs><clipPath id={id + '-window'}><rect x={left} y={top} width={right - left} height={bottom - top}/></clipPath><clipPath id={id + '-gain'}><rect x={left} y={top} width={right - left} height={Math.max(0, y(0) - top)}/></clipPath><clipPath id={id + '-loss'}><rect x={left} y={y(0)} width={right - left} height={Math.max(0, bottom - y(0))}/></clipPath></defs>
            {[0, .25, .5, .75, 1].map(f => { const value = geometry.min + f * (geometry.max - geometry.min); return <g key={f}><line className="payoff-studio__grid" x1={left} x2={right} y1={y(value)} y2={y(value)}/><text x={left - 8} y={y(value) + 4} textAnchor="end">{fmt(value, 0)}</text></g>; })}
            {[0, geometry.maxSpot / 2, geometry.maxSpot].map((spot, index) => <text key={spot} x={x(spot)} y={bottom + 24} textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{fmt(spot)}</text>)}
            <path d={path(analysis.curve) + `L${right},${y(0)}L${left},${y(0)}Z`} fill="#72afa3" opacity=".1" clipPath={`url(#${id}-gain)`}/><path d={path(analysis.curve) + `L${right},${y(0)}L${left},${y(0)}Z`} fill="#ff3654" opacity=".1" clipPath={`url(#${id}-loss)`}/>
            <line x1={left} x2={right} y1={y(0)} y2={y(0)} className="payoff-studio__zero"/>
            {[...new Set(analysis.legs.map((leg: any) => leg.strike))].map((strike: any) => <line key={strike} x1={x(strike)} x2={x(strike)} y1={top} y2={bottom} className="payoff-studio__strike"/>)}
            <g clipPath={`url(#${id}-window)`}>{geometry.contributions.map((leg: any, index: number) => <path key={leg.id} d={path(leg.points)} fill="none" stroke={colours[index % colours.length]} strokeWidth={leg.id === selectedLeg ? 1.8 : 1} opacity={leg.id === selectedLeg ? .9 : .4} strokeDasharray="4 4"/>)}{gross && <path d={path(analysis.curve, 'grossPayoff')} className="payoff-studio__gross"/>}<path d={path(analysis.curve)} className="payoff-studio__aggregate"/></g>
            <line x1={x(analysis.input.spot)} x2={x(analysis.input.spot)} y1={top} y2={bottom} className="payoff-studio__spot"/>
            {analysis.breakevens.map((spot: number) => <circle key={spot} cx={x(spot)} cy={y(0)} r="4" className="payoff-studio__breakeven"/>)}
            <circle cx={x(point.terminalSpot)} cy={y(point.terminalPnl)} r="4" className="payoff-studio__point"/>
          </svg> : <p className="payoff-studio__empty" role="status">{error || 'Repricing the current strategy…'}</p>}
        </div>
        <div className="payoff-studio__caption"><span>P&amp;L · {analysis?.input.currency || 'currency'}</span><span>Terminal spot Sₜ · {analysis?.input.currency || 'currency'}</span></div>
        <p className="payoff-studio__inspection">{point && analysis ? `Sₜ ${fmt(point.terminalSpot, 3)} → P&L ${fmt(point.terminalPnl)} ${analysis.input.currency}` : 'No stale profile is retained.'}<span>Hover or ← / → · Esc to reset</span></p>
        <p className="payoff-studio__roots">Break-even {analysis ? analysis.breakevens.length ? analysis.breakevens.map((spot: number) => fmt(spot, 3)).join(' · ') : 'none' : '—'}{analysis?.zeroIntervals.length ? ' · a zero-P&L interval is present; see exact analysis.' : ''}<span>Strikes: {analysis ? [...new Set(analysis.legs.map((leg: any) => leg.strike))].map((strike: any) => fmt(strike)).join(' / ') : '—'} · reference S: {analysis ? fmt(analysis.input.spot) : '—'}</span></p>
      </div>
      {editor && <div className="payoff-studio__editor">{editor}</div>}
    </div>
    {embedded && selectedPosition && <p className="payoff-studio__selected-context">Selected position · {selectedPosition.side} {selectedPosition.quantity}× European {selectedPosition.type} · strike {fmt(selectedPosition.strike)} · entry premium {fmt(selectedPosition.entryPremium, 4)} {analysis.input.currency} / unit · {selectedPosition.premiumSource === 'manual' ? 'manual entry' : 'BSM reference'}</p>}
    <p className="payoff-studio__explanation">The solid profile is expiry intrinsic value minus signed entry premiums. Dashed legs add to that profile. Gross payoff excludes premiums; pre-expiry BSM value and Greeks remain in {embedded ? 'Analyze' : 'the full analysis below'}. <span>Live engine preview · analytical bounds over Sₜ ≥ 0 · no market feed · explicit runs alone enter history.</span></p>
  </section>;
}
