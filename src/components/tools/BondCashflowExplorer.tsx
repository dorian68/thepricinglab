import React, { useEffect, useId, useRef, useState } from 'react';
import './InstrumentExplorers.css';

const fmt = (value: number, digits = 4) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
export default function BondCashflowExplorer({ result, embedded = false }: { result: any; embedded?: boolean }) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [scenarioIndex, setScenarioIndex] = useState(() => Math.max(0, result.scenarios.findIndex((row: any) => row.shockBp === 0)));
  const timelineRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(700);
  const height = embedded ? 270 : 290;
  const bottom = height - 50;
  useEffect(() => {
    if (!timelineRef.current) return;
    const observer = new ResizeObserver(([entry]) => { if (entry.contentRect.width > 0) setWidth(Math.max(540, entry.contentRect.width)); });
    observer.observe(timelineRef.current);
    return () => observer.disconnect();
  }, []);
  const id = useId();
  const selected = result.cashflows[Math.min(selectedIndex, result.cashflows.length - 1)];
  const start = Math.floor(selectedIndex / 24) * 24;
  const flows = result.cashflows.slice(start, start + 24);
  const maxFlow = Math.max(...flows.map((flow: any) => Math.max(flow.totalCashflowPer100, flow.presentValuePer100)), 1);
  const minTime = start === 0 ? 0 : result.cashflows[start - 1].timeYears;
  const maxTime = flows.at(-1).timeYears;
  const x = (time: number) => 38 + (time - minTime) / Math.max(1e-8, maxTime - minTime) * (width - 90);
  const y = (value: number) => bottom - value / maxFlow * (height - 110);
  const scenario = result.scenarios[scenarioIndex];
  return <section className={'qe-instrument qe-bond' + (embedded ? ' qe-instrument--embedded' : '')} aria-label={embedded ? 'Discounted bond cash flows' : undefined} aria-labelledby={embedded ? undefined : id} data-bond-cashflow-explorer="true">
    <header className="qe-instrument__heading">{!embedded && <div><p>Discount the future</p><h2 id={id}>Every payment. <em>In today's price.</em></h2></div>}<div className="qe-instrument__headline-value"><span>Dirty price · per 100 nominal</span><strong>{fmt(result.quote.dirtyPricePer100, 6)}</strong></div>{embedded && <p>{result.input.settlementDate} → {result.input.maturityDate} · {result.schedule.cashflowCount} payments · {result.input.currency}</p>}</header>
    <div className="qe-bond__quote-equation"><span>Clean <b>{fmt(result.quote.cleanPricePer100)}</b></span><i>+</i><span>Accrued <b>{fmt(result.quote.accruedInterestPer100)}</b></span><i>=</i><span>Dirty <b>{fmt(result.quote.dirtyPricePer100)}</b></span></div>
    <div className="qe-bond__flow-control"><label>Inspect a payment<select aria-label="Selected bond cash flow" value={selectedIndex} onChange={event => setSelectedIndex(Number(event.target.value))}>{result.cashflows.map((flow: any, index: number) => <option key={flow.paymentDate} value={index}>{flow.paymentDate} · {flow.principalPer100 ? 'coupon + redemption' : 'coupon'} · {fmt(flow.totalCashflowPer100)} / 100</option>)}</select></label><span>Payments {start + 1}–{Math.min(start + 24, result.cashflows.length)} of {result.cashflows.length}</span></div>
    <div ref={timelineRef} className="qe-bond__timeline" role="region" aria-label="Bond payment timeline" tabIndex={0}><svg viewBox={`0 0 ${width} ${height}`} role="group" aria-label="Contractual cash flows and their discounted present values per 100 nominal"><line x1="38" x2={width - 30} y1={bottom} y2={bottom} className="qe-bond__axis"/>
      {[0, .5, 1].map(f => <g key={f}><line x1="38" x2={width - 30} y1={y(maxFlow * f)} y2={y(maxFlow * f)} className="qe-bond__grid"/><text x="28" y={y(maxFlow * f) + 4} textAnchor="end">{fmt(maxFlow * f, 1)}</text></g>)}
      {flows.map((flow: any, index: number) => { const active = flow === selected, position = x(flow.timeYears); return <g role="button" tabIndex={0} aria-pressed={active} aria-label={`${fmt(flow.timeYears, 2)}y. Payment ${flow.paymentDate}, cash flow ${fmt(flow.totalCashflowPer100)}, present value ${fmt(flow.presentValuePer100)} per 100`} key={flow.paymentDate} className={'qe-bond__payment' + (active ? ' is-selected' : '')} onClick={() => setSelectedIndex(start + index)} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedIndex(start + index); } }}>
        <rect x={position - 8} y={y(flow.totalCashflowPer100)} width="8" height={Math.max(1, bottom - y(flow.totalCashflowPer100))} className="qe-bond__future"/><rect x={position + 1} y={y(flow.presentValuePer100)} width="8" height={Math.max(1, bottom - y(flow.presentValuePer100))} className="qe-bond__present"/>
        {active && <circle cx={position} cy={y(Math.max(flow.totalCashflowPer100, flow.presentValuePer100)) - 10} r="4"/>}
        {(index === 0 || index === flows.length - 1 || index % 4 === 0) && <text x={position} y={height - 25} textAnchor={index === flows.length - 1 ? 'end' : 'middle'}>{fmt(flow.timeYears, 2)}y</text>}
      </g>; })}
    </svg></div>
    <div className="qe-bond__legend"><span><i/>Contractual cash flow</span><span><i/>Discounted PV</span><span>Per 100 nominal · time from settlement</span></div>
    <section className="qe-instrument__detail" aria-label="Selected cash-flow evidence" aria-live="polite"><div><p>Payment on {selected.paymentDate}</p><h3>{selected.principalPer100 ? 'The principal returns.' : 'A coupon becomes present value.'}</h3></div><dl><div><dt>Coupon / 100</dt><dd>{fmt(selected.couponPer100, 6)}</dd></div><div><dt>Principal / 100</dt><dd>{fmt(selected.principalPer100, 6)}</dd></div><div><dt>Discount factor</dt><dd>{fmt(selected.discountFactor, 8)}</dd></div><div><dt>PV / 100</dt><dd data-selected-cashflow-pv={selected.presentValuePer100}>{fmt(selected.presentValuePer100, 8)}</dd></div></dl></section>
    <div className="qe-bond__comparison"><label>Compare an exact yield shock<select aria-label="Bond explorer yield scenario" value={scenarioIndex} onChange={event => setScenarioIndex(Number(event.target.value))}>{result.scenarios.map((row: any, index: number) => <option key={row.shockBp} value={index}>{row.shockBp >= 0 ? '+' : ''}{row.shockBp} bp · yield {fmt(row.yield * 100, 4)}%</option>)}</select></label><dl><div><dt>Exact clean / 100</dt><dd data-bond-explorer-clean={scenario.cleanPricePer100}>{fmt(scenario.cleanPricePer100, 6)}</dd></div><div><dt>Exact dirty change / 100</dt><dd>{fmt(scenario.exactChangePer100, 6)}</dd></div><div><dt>Duration + convexity change</dt><dd>{fmt(scenario.durationConvexityApproxChangePer100, 6)}</dd></div><div><dt>Approximation error / 100</dt><dd>{fmt(scenario.approximationErrorPer100, 8)}</dd></div></dl></div>
    <p className="qe-instrument__note">Contractual positive cash flows are shown per 100 nominal, before the position sign. Discounted flows sum to dirty price; clean price removes accrued interest. Scenario values are exact results of the existing yield engine; duration/convexity remains an explicitly labelled approximation. Full schedule, cash-flow DV01 attribution, diagnostics and exports remain below.</p>
  </section>;
}
