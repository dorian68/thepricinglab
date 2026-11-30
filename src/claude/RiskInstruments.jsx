import React, { useId, useMemo, useState } from 'react';
import { attributeOptionPnl, hedgeLedger, simulateHedgePath } from '../lib/riskInstruments.mjs';
import { AssumptionSection, FocusCanvas, FocusPanel } from '../components/tools/FocusCanvas';
import PortfolioGreeks from './PortfolioGreeks';
import './riskInstruments.css';

const OPTION = { type: 'call', spot: '100', strike: '100', expiry: '30', vol: '24', rate: '3', yield: '0',
  side: 'short', quantity: '1', multiplier: '100' };
const OPTION_FIELDS = [
  ['type', 'European option', ['Call', 'Put']], ['spot', 'Spot (USD)'], ['strike', 'Strike (USD)'],
  ['expiry', 'Expiry (calendar days)'], ['vol', 'Annual volatility (%)'], ['rate', 'Rate (%)'],
  ['side', 'Option position', ['Long', 'Short']], ['quantity', 'Contracts'], ['multiplier', 'Units per contract'],
];
const SHOCK_FIELDS = [['spotShock', 'Spot change (USD)'], ['volShock', 'Volatility change (pp)'],
  ['elapsed', 'Elapsed calendar days'], ['rateShock', 'Rate change (pp)']];
const HEDGE_FIELDS = [['seed', 'Path seed'], ['drift', 'Annual spot drift P (%)'], ['fees', 'Stock execution cost (bps)']];
const SCHEDULES = { unhedged: 'Unhedged', daily: 'Daily', frequent: 'Four times a day', manual: 'Manual' };
const INSTRUMENTS = {
  'delta-hedging': ['Delta Hedging', 'Simulator', 'What happens between hedge trades?', HedgeSimulator],
  'pnl-attribution': ['P&L Attribution', 'Lab', 'What actually explains your P&L?', AttributionLab],
  'portfolio-greeks': ['Portfolio Greeks', 'Lab', 'What is the actual exposure of your book?', PortfolioGreeks],
};
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
const format = value => number.format(value);
const signed = value => (value > 0 ? '+' : '') + format(value);

function read(values, key) {
  const raw = values[key];
  if (typeof raw !== 'string' || raw.trim() === '' || !Number.isFinite(Number(raw))) throw new Error('Enter a finite value for ' + key + '.');
  return Number(raw);
}

function optionOf(values) {
  return {
    optionType: values.type, spot: read(values, 'spot'), strike: read(values, 'strike'),
    maturityYears: read(values, 'expiry') / 365, volatility: read(values, 'vol') / 100,
    riskFreeRate: read(values, 'rate') / 100, dividendYield: read(values, 'yield') / 100,
  };
}

function positionOf(values) {
  return { side: values.side, quantity: read(values, 'quantity'), multiplier: read(values, 'multiplier') };
}

function Fields({ fields, values, set }) {
  return <div className="risk-lab-fields">{fields.map(([key, label, options]) =>
    <label key={key}>{label}{options
      ? <select value={values[key]} onChange={event => set(key, event.target.value)}>
        {options.map(value => <option key={value} value={value.toLowerCase()}>{value}</option>)}
      </select>
      : <input type="number" step="any" required value={values[key]} onChange={event => set(key, event.target.value)}/>}
    </label>)}</div>;
}

function useRun() {
  const [execution, setExecution] = useState({ status: 'idle', result: null, error: '' });
  async function execute(calculate) {
    setExecution({ status: 'running', result: null, error: '' });
    try {
      setExecution({ status: 'done', result: await calculate(), error: '' });
    } catch (error) {
      setExecution({ status: 'error', result: null, error: error.message });
    }
  }
  return [execution, execute];
}

function Evidence({ label, data, name, engine, id, stale }) {
  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = name + '.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <details className="risk-lab-evidence"><summary>{label}</summary><p>{engine}</p><code>{id}</code>
    <button className="risk-lab-secondary" type="button" onClick={download} disabled={stale}>Export JSON</button>
  </details>;
}

function RunAction({ execution, stale, run, children }) {
  return <div className="risk-lab-run">
    <button className="btn btn-primary" type="button" onClick={run} disabled={execution.status === 'running'}>
      {execution.status === 'running' ? 'Calculating…' : children}</button>
    {execution.error && <p role="alert">{execution.error}</p>}
    {stale && <p role="status">Inputs changed. Run again to update the result.</p>}
  </div>;
}

function Metric({ label, value, stale }) {
  return <div className="risk-lab-metric"><span>{stale ? 'Previous run · ' : ''}{label}</span>
    <strong>{signed(value)} <small>USD</small></strong></div>;
}

function Strip({ values }) {
  return <dl className="risk-lab-strip">{values.map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{format(value)}</dd></div>)}</dl>;
}

function Choices({ choices, label, selected, select }) {
  return <div className="risk-lab-modes" role="group" aria-label={label}>{Object.entries(choices).map(([key, value]) =>
    <button key={key} type="button" aria-pressed={selected === key} onClick={() => select(key)}>{value}</button>)}</div>;
}

function HedgeFigure({ rows, cursor, setCursor, deltaScale }) {
  const titleId = useId();
  const fillId = useId();
  const low = Math.min(...rows.map(row => row.spot));
  const high = Math.max(...rows.map(row => row.spot));
  const padding = Math.max((high - low) * 0.1, high * 0.01);
  const left = 96;
  const right = 724;
  const x = step => left + step * (right - left) / (rows.length - 1);
  const y = price => 202 - 180 * (price - low + padding) / (high - low + 2 * padding);
  const deltaY = value => 277 - 36 * value / deltaScale;
  const path = rows.map(row => x(row.step) + ',' + y(row.spot)).join(' ');
  const deltaPath = rows.map(row => x(row.step) + ',' + deltaY(row.netDelta)).join(' ');
  const active = rows[cursor];
  return <figure className="risk-lab-figure">
    <figcaption id={titleId}><strong>Underlying path &amp; net delta</strong><span>Hypothetical GBM under P</span></figcaption>
    <svg viewBox="0 0 760 346" role="img" aria-labelledby={titleId} className="risk-lab-path"
      onClick={event => {
        const bounds = event.currentTarget.getBoundingClientRect();
        const relative = ((event.clientX - bounds.left) * 760 / bounds.width - left) / (right - left);
        if (relative >= 0 && relative <= 1) setCursor(Math.round(relative * (rows.length - 1)));
      }}>
      <defs><linearGradient id={fillId} x2="0" y2="100%"><stop stopColor="#ff3654" stopOpacity=".23"/><stop offset="1" stopColor="#ff3654" stopOpacity=".025"/></linearGradient></defs>
      {[0, 1, 2, 3].map(index => {
        const mark = low - padding + (high - low + 2 * padding) * index / 3;
        return <g key={index}><line x1={left} x2={right} y1={y(mark)} y2={y(mark)} stroke="#293442" strokeDasharray="3 5"/>
          <text x={left - 8} y={y(mark) + 4} textAnchor="end">{Number(mark.toPrecision(4)).toLocaleString('en-US', { notation: 'compact', maximumFractionDigits: 1 })}</text></g>;
      })}
      <polygon points={left + ',202 ' + path + ' ' + right + ',202'} fill={'url(#' + fillId + ')'}/>
      <polyline fill="none" stroke="#ff3654" strokeWidth="2.5" points={path}/>
      {rows.filter(row => row.trade !== 0 && row.step < rows.length - 1).map(row =>
        <circle key={row.step} cx={x(row.step)} cy={y(row.spot)} r="2" fill="#ffb5c2"/>)}
      <text x={left} y="14">Spot (USD)</text>
      <text x={left} y="228">Net delta (shares)</text>
      <line x1={left} x2={right} y1={deltaY(0)} y2={deltaY(0)} stroke="#506275" strokeDasharray="3 5"/>
      <text x={left - 8} y={deltaY(0) + 4} textAnchor="end">0</text>
      <polyline fill="none" stroke="#8bb4d3" strokeWidth="2.1" points={deltaPath}/>
      <line x1={x(cursor)} x2={x(cursor)} y1="22" y2="315" stroke="#f8f9fb" strokeOpacity=".56" strokeDasharray="4 5"/>
      <circle cx={x(cursor)} cy={y(active.spot)} r="4" fill="#f8f9fb"/>
      <circle cx={x(cursor)} cy={deltaY(active.netDelta)} r="4" fill="#c2dbed"/>
      <text x={left} y="337">Day 0</text><text x={right} y="337" textAnchor="end">Day {format(rows.at(-1).day)}</text>
    </svg>
    <label className="risk-lab-cursor">Observation <span>Day {format(active.day)} · {format(active.spot)} USD</span>
      <input type="range" min="0" max={rows.length - 1} value={cursor} onChange={event => setCursor(Number(event.target.value))}/></label>
  </figure>;
}

function HedgeSimulator({ methodology, ...canvas }) {
  const [values, setValues] = useState({ ...OPTION, seed: '4821', drift: '5', fees: '2' });
  const [execution, execute] = useRun();
  const [schedule, setSchedule] = useState('daily');
  const [manualSteps, setManualSteps] = useState([]);
  const [cursor, setCursor] = useState(0);
  const snapshot = execution.result;
  const ledgers = useMemo(() => snapshot && Object.fromEntries(Object.keys(SCHEDULES).map(key =>
    [key, hedgeLedger({ ...snapshot, schedule: key, manualSteps })])), [snapshot, manualSteps]);
  const deltaScale = useMemo(() => ledgers ? Math.max(1, ...Object.values(ledgers).flatMap(ledger =>
    ledger.rows.map(row => Math.abs(row.netDelta)))) : 1, [ledgers]);
  const active = ledgers?.[schedule].rows[cursor];
  const stale = snapshot && snapshot.values !== values;
  const set = (key, value) => setValues(previous => ({ ...previous, [key]: value }));
  async function run() {
    setCursor(0);
    setManualSteps([]);
    await execute(async () => {
      const option = optionOf(values);
      const position = positionOf(values);
      const costBps = read(values, 'fees');
      const path = await simulateHedgePath({ option, seed: read(values, 'seed'), drift: read(values, 'drift') / 100, expiryDays: read(values, 'expiry') });
      hedgeLedger({ option, position, path, costBps, schedule: 'daily' });
      return { values, option, position, path, costBps };
    });
  }
  const assumptions = <fieldset className="risk-focus__inputs" disabled={execution.status === 'running'}>
    <legend className="sr-only">Position and path inputs</legend>
    <AssumptionSection title="Option position" summary={values.side + ' ' + values.quantity + ' × ' + values.multiplier} defaultOpen>
      <Fields fields={OPTION_FIELDS} values={values} set={set}/>
    </AssumptionSection>
    <AssumptionSection title="Path & execution" summary={'seed ' + values.seed + ' · ' + values.fees + ' bp'} defaultOpen>
      <Fields fields={HEDGE_FIELDS} values={values} set={set}/>
    </AssumptionSection>
  </fieldset>;
  const runControl = <RunAction execution={execution} stale={stale} run={run}>Simulate shared path</RunAction>;
  return <FocusCanvas {...canvas} views={{explore:'Experiment'}} inspector={assumptions} inspectorLabel="Position & path">
    <FocusPanel view="explore">
    <section className="risk-lab-stage" id="risk-lab-result" aria-label="Hedge results">
      {active ? <>
        <div className="risk-focus__stage-heading"><Metric label="P&L at selected observation" value={active.pnl} stale={stale}/>{runControl}</div>
        <HedgeFigure rows={ledgers[schedule].rows} cursor={cursor} setCursor={setCursor} deltaScale={deltaScale}/>
        <Choices choices={SCHEDULES} label="Hedge schedule" selected={schedule} select={setSchedule}/>
        {schedule === 'manual' && <button className="risk-lab-secondary" type="button"
          disabled={cursor === ledgers.manual.rows.length - 1} aria-pressed={manualSteps.includes(cursor)}
          onClick={() => setManualSteps(previous => previous.includes(cursor) ? previous.filter(step => step !== cursor) : [...previous, cursor].sort((a, b) => a - b))}>
          {manualSteps.includes(cursor) ? 'Remove this hedge trade' : 'Rebalance at this observation'}</button>}
        <p className="focus-canvas__lead">Select an observation on the path or with the slider. In Manual, place or remove a hedge at that observation.</p>
      </> : <div className="risk-lab-empty"><h2>Follow the hedge between trades.</h2><p>Simulate one path, then step through it and compare four hedge schedules against exactly the same observations.</p></div>}
      {!active && runControl}
    </section>
    </FocusPanel>
    <FocusPanel view="analyze">
      {active ? <section className="risk-lab-stage">
        <h2>Position at observation {format(active.day)} days</h2>
        {stale && <p role="status">Previous run. Recalculate to apply the edited assumptions.</p>}
        <Strip values={[
          ['Option mark (USD)', active.optionValue], ['Option delta (shares)', active.optionDelta], ['Stock held (shares)', active.shares],
          ['Net delta (shares)', active.netDelta], ['Cash (USD)', active.cash], ['Costs to date (USD)', active.totalFees],
          ...(cursor === ledgers[schedule].rows.length - 1 ? [['Option settlement (USD)', active.optionSettlement]] : []),
        ]}/>
        <h2>One path, different hedge schedules</h2>
        <table className="risk-lab-table"><thead><tr><th>Schedule</th><th>Expiry P&L (USD)</th><th>Costs (USD)</th></tr></thead>
          <tbody>{Object.entries(ledgers).map(([key, ledger]) => <tr key={key}><th scope="row">{SCHEDULES[key]}</th>
            <td>{signed(ledger.hedgeError)}</td><td>{format(ledger.totalFees)}</td></tr>)}</tbody></table>
        {schedule !== 'unhedged' && <p className="risk-lab-note">{SCHEDULES[schedule]} versus unhedged at expiry on this path · <strong>{signed(ledgers[schedule].hedgeError - ledgers.unhedged.hedgeError)} USD</strong></p>}
      </section> : <p className="focus-canvas__lead">Simulate a path in Experiment to inspect the positions and compare schedules.</p>}
    </FocusPanel>
    <FocusPanel view="evidence">
      {snapshot && <Evidence label="Simulation evidence" name="delta-hedge-evidence" id={snapshot.path.analysisId} stale={stale}
        engine={'Monte Carlo ' + snapshot.path.engineVersion + ' · path 0 · seed ' + snapshot.path.seed}
        data={{ path: snapshot.path, option: snapshot.option, position: snapshot.position, costBps: snapshot.costBps, manualSteps, ledgers }}/>}
      <details className="risk-lab-evidence"><summary>Funding &amp; settlement</summary><p>ACT/365F, four equal observations per calendar day and a non-dividend-paying stock. The option premium and stock trades flow through cash. Cash borrows or earns the continuous risk-free rate. Stock orders incur the stated proportional fee, including liquidation. Cash settlement closes the European option at expiry. Cash funds the starting marked portfolio before fees. One synthetic path is a teaching scenario.</p></details>
      {methodology}
    </FocusPanel>
  </FocusCanvas>;
}

function Waterfall({ result }) {
  const [selected, setSelected] = useState('Residual');
  let running = 0;
  const bars = [...result.terms, { key: 'Residual', value: result.residual, formula: 'Exact repricing − Taylor approximation' }].map(term => {
    const before = running;
    running += term.value;
    return { ...term, before, after: running };
  });
  bars.push({ key: 'Exact', value: result.exact, before: 0, after: result.exact, formula: 'Shocked model value − initial model value' });
  const low = Math.min(0, ...bars.map(bar => Math.min(bar.before, bar.after)));
  const high = Math.max(0, ...bars.map(bar => Math.max(bar.before, bar.after)));
  const y = value => 190 - (value - low) * 158 / Math.max(high - low, 0.01);
  const chosen = bars.find(item => item.key === selected);
  return <figure className="risk-lab-figure">
    <figcaption><strong>P&amp;L bridge</strong><span>Signed contributions in USD</span></figcaption>
    <svg viewBox="0 0 658 215" role="img" aria-label="Waterfall of contributions ending at the exact P&L">
      <line x1="10" x2="648" y1={y(0)} y2={y(0)} stroke="#506275" strokeDasharray="4 5"/>
      {bars.map((bar, index) => {
        const x = 26 + 92 * index;
        return <g key={bar.key} className="risk-focus__contribution" onClick={() => setSelected(bar.key)} opacity={bar.key === selected ? 1 : .65}>
          {index < bars.length - 2 && <line x1={x + 56} x2={x + 92} y1={y(bar.after)} y2={y(bar.after)} stroke="#8594a6" strokeDasharray="3 3"/>}
          <rect x={x} y={Math.min(y(bar.before), y(bar.after))} width="56"
            height={Math.max(1, Math.abs(y(bar.before) - y(bar.after)))}
            fill={bar.value < 0 ? '#ff3654' : bar.key === 'Exact' ? '#f8f9fb' : '#89b6d2'}/>
          <text x={x + 28} y="209" textAnchor="middle">{bar.key}</text>
        </g>;
      })}
    </svg>
    <Choices label="P&L contribution" choices={Object.fromEntries(bars.map(bar => [bar.key, bar.key]))} selected={selected} select={setSelected}/>
    <p className="risk-lab-note"><strong>{signed(chosen.value)} USD</strong> · {chosen.formula}</p>
  </figure>;
}

function AttributionLab({ methodology, ...canvas }) {
  const [values, setValues] = useState({ ...OPTION, side: 'long', spotShock: '4', volShock: '2', elapsed: '2', rateShock: '0.25' });
  const [execution, execute] = useRun();
  const result = execution.result?.data;
  const stale = execution.result && execution.result.values !== values;
  const set = (key, value) => setValues(previous => ({ ...previous, [key]: value }));
  function run() {
    return execute(async () => ({ values, data: await attributeOptionPnl({
      option: optionOf(values), position: positionOf(values), shocks: {
        spot: read(values, 'spotShock'), volatilityPoints: read(values, 'volShock'),
        elapsedDays: read(values, 'elapsed'), ratePoints: read(values, 'rateShock'),
      },
    }) }));
  }
  const assumptions = <fieldset className="risk-focus__inputs" disabled={execution.status === 'running'}>
    <legend className="sr-only">Starting position and market changes</legend>
    <AssumptionSection title="Market changes" summary={'S ' + values.spotShock + ' USD · σ ' + values.volShock + ' pp'} defaultOpen>
      <Fields fields={SHOCK_FIELDS} values={values} set={set}/>
    </AssumptionSection>
    <AssumptionSection title="Starting position" summary={values.side + ' ' + values.type + ' · K ' + values.strike}>
        <Fields fields={[...OPTION_FIELDS, ['yield', 'Dividend yield (%)']]} values={values} set={set}/>
    </AssumptionSection>
  </fieldset>;
  const runControl = <RunAction execution={execution} stale={stale} run={run}>Reprice &amp; attribute</RunAction>;
  return <FocusCanvas {...canvas} views={{explore:'Experiment'}} inspector={assumptions} inspectorLabel="Position & shocks">
    <FocusPanel view="explore">
      <section className="risk-lab-stage" id="risk-lab-result" aria-label="Attribution results">
        {result ? <>
          <div className="risk-focus__stage-heading"><Metric label="Exact revaluation P&L" value={result.exact} stale={stale}/>{runControl}</div>
          {(result.limit !== 'closed_form' || result.shockedLimit !== 'closed_form') && <p role="status">At least one mark is at expiry or zero volatility. Local sensitivities use the engine’s boundary conventions.</p>}
          <Waterfall result={result}/>
        </> : <div className="risk-lab-empty"><h2>Reprice the position. Explain the difference.</h2><p>Apply a spot, volatility, time or rate shock to compare exact revaluation with the Greek approximation.</p></div>}
        {!result && runControl}
      </section>
    </FocusPanel>
    <FocusPanel view="analyze">
      {result ? <section className="risk-lab-stage">
        <h2>From the initial mark to exact P&amp;L</h2>
        {stale && <p role="status">Previous run. Reprice to apply the edited assumptions.</p>}
        <Strip values={['Initial mark', 'Shocked mark', 'Greek approximation', 'Residual'].map((label, index) =>
          [label + ' (USD)', [result.initialValue, result.finalValue, result.approximation, result.residual][index]])}/>
        <table className="risk-lab-table"><thead><tr><th>Contribution</th><th>USD</th></tr></thead>
          <tbody>{[...result.terms, {key:'Residual', value:result.residual}, {key:'Exact revaluation', value:result.exact}].map(term =>
            <tr key={term.key}><th scope="row">{term.key}</th><td>{signed(term.value)}</td></tr>)}</tbody></table>
      </section> : <p className="focus-canvas__lead">Run the revaluation in Experiment to inspect the signed contributions.</p>}
    </FocusPanel>
    <FocusPanel view="evidence">
      {result && <Evidence label="Repricing evidence" name="pnl-attribution" id={result.analysisId}
        engine={'Black–Scholes engine ' + result.source} data={result} stale={stale}/>}
      <details className="risk-lab-evidence"><summary>Shock conventions</summary><p>Rates and volatility changes are percentage points. Elapsed time is in calendar days under ACT/365F. The expansion uses initial Greeks with second order in spot only. The residual includes higher-order and cross-factor effects.</p></details>
      {methodology}
    </FocusPanel>
  </FocusCanvas>;
}

export default function RiskInstruments({ instrument, breadcrumb, methodology }) {
  const [title, suffix, question, Instrument] = INSTRUMENTS[instrument];
  return <div className="container page risk-lab">
    <Instrument title={<>{title} <em>{suffix}.</em></>} eyebrow={<>{breadcrumb} / Risk &amp; Hedging</>}
      description={question} methodology={methodology}/>
  </div>;
}
