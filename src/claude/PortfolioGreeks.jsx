import React, { useEffect, useId, useRef, useState } from 'react';
import { analyzePayoffStrategy, PAYOFF_STRATEGY_ENGINE_VERSION } from '../lib/payoffStrategy.mjs';

const GREEKS = {
  delta: { title: 'Delta', unit: 'USD P&L / +1 USD spot' },
  gamma: { title: 'Gamma', unit: 'USD P&L / (1 USD spot)²' },
  vega: { title: 'Vega', unit: 'USD P&L / +1 volatility point' },
  theta: { title: 'Theta', unit: 'USD P&L / calendar day' },
  rho: { title: 'Rho', unit: 'USD P&L / +1 rate point' },
};
const DEFAULTS = { spot: '100', volatility: '20', maturity: '1', rate: '5', dividend: '0', multiplier: '100', spotShock: '5', volShock: '2' };
const initialLegs = () => [
  { id: 'leg-1', type: 'call', side: 'long', strike: '100', quantity: '1' },
  { id: 'leg-2', type: 'call', side: 'short', strike: '110', quantity: '1' },
];
const format = value => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 7 }).format(Object.is(value, -0) ? 0 : value);
const signed = value => `${value > 0 ? '+' : ''}${format(value)}`;
const numberOf = (value, label) => {
  if (typeof value !== 'string' || value.trim() === '' || !Number.isFinite(Number(value))) throw new Error(`${label} must be a finite number.`);
  return Number(value);
};

function Contributions({ analysis, greek, mode }) {
  const titleId = useId();
  const figure = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    const measure = () => setCompact(element.clientWidth <= 520);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const rows = analysis.legs.map(leg => ({ leg, value: leg.greeks[greek] }));
  const max = Math.max(1e-12, ...rows.map(row => Math.abs(row.value)));
  const zero = mode === 'gross' ? (compact ? 165 : 152) : (compact ? 335 : 430);
  const span = mode === 'gross' ? (compact ? 340 : 560) : (compact ? 170 : 275);
  const rowHeight = compact ? 44 : 38;
  const height = Math.max(155, rows.length * rowHeight + 50);
  return <figure ref={figure} className="risk-lab-figure">
    <figcaption id={titleId}><strong>{GREEKS[greek].title} by position</strong><span>{mode === 'gross' ? 'Absolute exposure' : 'Signed exposure'} · {GREEKS[greek].unit}</span></figcaption>
    <svg viewBox={`0 0 ${compact ? 520 : 760} ${height}`} role="img" aria-labelledby={titleId}>
      <line x1={zero} x2={zero} y1="16" y2={height - 24} stroke="#778597"/>
      {rows.map(({ leg, value }, index) => {
        const shown = mode === 'gross' ? Math.abs(value) : value;
        const width = Math.abs(shown) / max * span;
        const y = 31 + index * rowHeight;
        return <g key={leg.id}>
          <text x="5" y={y + 4} style={compact ? { fontSize: 24 } : undefined}>{index + 1}. {leg.side === 'long' ? '+' : '−'}{compact ? '' : `${leg.quantity} `}{leg.type}</text>
          <rect x={shown < 0 ? zero - width : zero} y={y - 10} width={width} height="17" rx="2" fill={value < 0 ? '#a7b6c9' : '#ff3654'}/>
        </g>;
      })}
      <text x={zero} y={height - 4} textAnchor="middle" style={compact ? { fontSize: 24 } : undefined}>0</text>
    </svg>
  </figure>;
}

export default function PortfolioGreeks() {
  const exposuresId = `portfolio-exposures-${useId().replace(/:/g, '')}`;
  const [values, setValues] = useState(DEFAULTS);
  const [legs, setLegs] = useState(initialLegs);
  const [greek, setGreek] = useState('delta');
  const [mode, setMode] = useState('net');
  const [execution, setExecution] = useState({ status: 'idle', result: null, error: '' });
  const request = useRef(0);
  const nextId = useRef(3);
  useEffect(() => () => { request.current += 1; }, []);
  const draftKey = JSON.stringify({ values, legs });
  const snapshot = execution.result;
  const stale = Boolean(snapshot && snapshot.draftKey !== draftKey);
  const busy = execution.status === 'running';
  const set = (key, value) => setValues(previous => ({ ...previous, [key]: value }));
  const setLeg = (id, key, value) => setLegs(previous => previous.map(leg => leg.id === id ? { ...leg, [key]: value } : leg));

  async function run(event) {
    event.preventDefault();
    const token = ++request.current;
    setExecution(previous => ({ ...previous, status: 'running', error: '' }));
    try {
      const input = {
        spot: numberOf(values.spot, 'Spot'),
        volatility: numberOf(values.volatility, 'Volatility') / 100,
        timeToMaturity: numberOf(values.maturity, 'Maturity'),
        riskFreeRate: numberOf(values.rate, 'Rate') / 100,
        dividendYield: numberOf(values.dividend, 'Dividend yield') / 100,
        currency: 'USD',
        contractMultiplier: numberOf(values.multiplier, 'Contract multiplier'),
        gridPoints: 101,
        legs: legs.map((leg, index) => ({
          ...leg, strike: numberOf(leg.strike, `Position ${index + 1} strike`), quantity: numberOf(leg.quantity, `Position ${index + 1} contracts`),
          premiumSource: 'model', manualPremium: null,
        })),
      };
      const shock = { spotPercent: numberOf(values.spotShock, 'Spot shock'), volatilityPoints: numberOf(values.volShock, 'Volatility shock') };
      const shockedInput = { ...input, spot: input.spot * (1 + shock.spotPercent / 100), volatility: input.volatility + shock.volatilityPoints / 100 };
      const [base, shocked] = await Promise.all([analyzePayoffStrategy(input), analyzePayoffStrategy(shockedInput)]);
      const totals = Object.fromEntries(Object.keys(GREEKS).map(key => {
        const contributions = base.legs.map(leg => leg.greeks[key]);
        return [key, {
          net: base.greeks[key], gross: contributions.reduce((sum, value) => sum + Math.abs(value), 0),
          positive: contributions.filter(value => value > 0).reduce((sum, value) => sum + value, 0),
          negative: contributions.filter(value => value < 0).reduce((sum, value) => sum + value, 0),
        }];
      }));
      const scenarioContributions = base.legs.map((leg, index) => ({ id: leg.id, baseValue: leg.modelValue, shockedValue: shocked.legs[index].modelValue, change: shocked.legs[index].modelValue - leg.modelValue }));
      const result = { draftKey, base, shocked, shock, totals, scenarioContributions, scenarioPnl: shocked.summary.currentModelValue - base.summary.currentModelValue };
      if (token === request.current) setExecution({ status: 'done', result, error: '' });
    } catch (error) {
      if (token === request.current) setExecution(previous => ({ ...previous, status: 'error', error: error instanceof Error ? error.message : 'The book could not be calculated.' }));
    }
  }

  function exportEvidence() {
    if (!snapshot || stale || busy) return;
    const { draftKey: _draftKey, ...evidence } = snapshot;
    const content = {
      schemaVersion: 'tpl.portfolio-greeks.evidence.v1', engineVersion: PAYOFF_STRATEGY_ENGINE_VERSION,
      scope: 'One USD underlying; common maturity, volatility and contract multiplier; European BSM; same-date exact scenario repricing.',
      greekUnits: Object.fromEntries(Object.entries(GREEKS).map(([key, data]) => [key, data.unit])),
      aggregation: 'net = sum(signed contributions); gross = sum(abs(contributions)); no cross-currency or cross-underlying aggregation.',
      ...evidence,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(content, null, 2) + '\n'], { type: 'application/json;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `portfolio-greeks-${snapshot.base.analysisId.slice(0, 12)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const selected = snapshot?.totals[greek];
  return <form className="risk-lab-grid" onSubmit={run}>
    <section id={exposuresId} className="risk-lab-stage" aria-label="Portfolio exposures and positions" tabIndex={-1} style={{ scrollMarginTop: 110 }}>
      {snapshot ? <>
        <div className="risk-lab-metric"><span>{stale ? 'Previous run · ' : ''}{mode === 'net' ? 'Net' : 'Gross'} {GREEKS[greek].title}</span>
          <strong>{mode === 'net' ? signed(selected.net) : format(selected.gross)}</strong><span>{GREEKS[greek].unit}</span></div>
        <div className="risk-lab-modes" role="group" aria-label="Greek to inspect">{Object.entries(GREEKS).map(([key, data]) =>
          <button type="button" key={key} aria-pressed={greek === key} onClick={() => setGreek(key)}>{data.title}</button>)}</div>
        <div className="risk-lab-modes" role="group" aria-label="Exposure aggregation">{['net', 'gross'].map(key =>
          <button type="button" key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>{key === 'net' ? 'Signed / net' : 'Absolute / gross'}</button>)}</div>
        <Contributions analysis={snapshot.base} greek={greek} mode={mode}/>
        <dl className="risk-lab-strip">
          <div><dt>Positive {GREEKS[greek].title}</dt><dd>{signed(selected.positive)}</dd></div>
          <div><dt>Negative {GREEKS[greek].title}</dt><dd>{signed(selected.negative)}</dd></div>
          <div><dt>Net {GREEKS[greek].title}</dt><dd>{signed(selected.net)}</dd></div>
          <div><dt>Gross {GREEKS[greek].title}</dt><dd>{format(selected.gross)}</dd></div>
        </dl>
        <h2>Position contributions</h2>
        <div role="region" aria-label="Position contribution table" tabIndex={0} style={{ overflowX: 'auto' }}>
          <table className="risk-lab-table"><caption className="sr-only">Signed {GREEKS[greek].title} and exact same-date scenario mark changes for every position.</caption>
            <thead><tr><th scope="col">Position</th><th scope="col">K (USD)</th><th scope="col">{GREEKS[greek].title}</th><th scope="col">Mark Δ (USD)</th></tr></thead>
            <tbody>{snapshot.base.legs.map((leg, index) => <tr key={leg.id}><th scope="row">{index + 1}. {leg.side === 'long' ? '+' : '−'}{leg.quantity} {leg.type}</th>
              <td>{format(leg.strike)}</td><td>{signed(leg.greeks[greek])}</td><td>{signed(snapshot.scenarioContributions[index].change)}</td></tr>)}</tbody>
            <tfoot><tr><th scope="row">Net book</th><td>—</td><td>{signed(selected.net)}</td><td>{signed(snapshot.scenarioPnl)}</td></tr></tfoot>
          </table>
        </div>
        <dl className="risk-lab-strip">
          <div><dt>Base mark (USD)</dt><dd>{signed(snapshot.base.summary.currentModelValue)}</dd></div>
          <div><dt>Shocked mark (USD)</dt><dd>{signed(snapshot.shocked.summary.currentModelValue)}</dd></div>
          <div><dt>Exact mark change (USD)</dt><dd>{signed(snapshot.scenarioPnl)}</dd></div>
        </dl>
        <p>Scenario: spot {signed(snapshot.shock.spotPercent)}%, volatility {signed(snapshot.shock.volatilityPoints)} points. Same positions and valuation date; no trading, passage of time, funding or transaction costs.</p>
        <details className="risk-lab-evidence"><summary>Model &amp; reproducible evidence</summary>
          <p>Payoff Strategy engine {snapshot.base.engineVersion}, European Black–Scholes–Merton under Q. Every contribution includes side × contracts × common multiplier. One volatility/rate point is one percentage point; Theta is per calendar day. Gross is the sum of absolute contributions, not a directional book Greek.</p>
          <p>Base analysis</p><code>{snapshot.base.analysisId}</code><p>Shocked analysis</p><code>{snapshot.shocked.analysisId}</code>
          <button className="risk-lab-secondary" type="button" disabled={stale || busy} onClick={exportEvidence}>Export JSON evidence</button>
          {stale && <p>Recalculate the changed inputs before exporting.</p>}
        </details>
      </> : <div className="risk-lab-empty"><h2>See what cancels. See what remains.</h2><p>Build a European options book, then inspect each position's contribution to five Greeks. Compare directional net risk with gross exposure and an exact spot / volatility scenario.</p></div>}

      <h2 style={{ marginTop: 28 }}>Positions</h2>
      <p className="risk-lab-note">One USD underlying, common maturity, volatility and multiplier. Contracts are positive integers; the side carries the sign. Up to 20 positions.</p>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: '14px 0' }}><legend className="sr-only">Option positions</legend>
        {legs.map((leg, index) => <fieldset key={leg.id} style={{ border: 0, borderBottom: '1px solid #29313e', padding: '12px 0', margin: 0, minWidth: 0 }}>
          <legend style={{ fontSize: '.8rem', padding: 0 }}>Position {index + 1}</legend>
          <div className="risk-lab-fields" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(100px, 1fr))' }}>
            <label>Option type<select aria-label={`Position ${index + 1} option type`} value={leg.type} onChange={event => setLeg(leg.id, 'type', event.target.value)}><option value="call">Call</option><option value="put">Put</option></select></label>
            <label>Side<select aria-label={`Position ${index + 1} side`} value={leg.side} onChange={event => setLeg(leg.id, 'side', event.target.value)}><option value="long">Long</option><option value="short">Short</option></select></label>
            <label>Strike (USD)<input aria-label={`Position ${index + 1} strike (USD)`} type="number" step="any" min="0.00000001" max="1000000000" required value={leg.strike} onChange={event => setLeg(leg.id, 'strike', event.target.value)}/></label>
            <label>Contracts<input aria-label={`Position ${index + 1} contracts`} type="number" step="1" min="1" max="1000000" required value={leg.quantity} onChange={event => setLeg(leg.id, 'quantity', event.target.value)}/></label>
          </div>
          <button type="button" className="risk-lab-secondary" style={{ marginTop: 8, minHeight: 44 }} disabled={legs.length === 1} aria-label={`Remove position ${index + 1}`} onClick={() => setLegs(previous => previous.filter(item => item.id !== leg.id))}>Remove</button>
        </fieldset>)}
        <button type="button" className="risk-lab-secondary" style={{ marginTop: 12, minHeight: 44 }} disabled={legs.length >= 20} onClick={() => {
          const id = `leg-${nextId.current++}`;
          setLegs(previous => [...previous, { id, type: 'call', side: 'long', strike: values.spot, quantity: '1' }]);
        }}>Add position</button>
      </fieldset>
      <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Calculating…' : 'Recalculate after editing positions'}</button>
      {snapshot && !stale && !busy && <p className="risk-lab-note"><a href={`#${exposuresId}`}>View updated exposures ↑</a></p>}
    </section>

    <section className="risk-lab-parameters" aria-labelledby="portfolio-assumptions-title">
      <h2 id="portfolio-assumptions-title">Shared book assumptions</h2>
      <fieldset disabled={busy}><legend className="sr-only">Common market and contract assumptions</legend>
        <div className="risk-lab-fields">{[
          ['spot', 'Spot (USD)', 0.00000001, 1000000000], ['volatility', 'Volatility (%)', 0.0001, 500],
          ['maturity', 'Maturity (years)', 0.00000001, 100], ['multiplier', 'Units / contract', 0.00000001, 1000000000],
          ['rate', 'Rate (%)', -100, 100], ['dividend', 'Dividend yield (%)', -100, 100],
        ].map(([key, label, min, max]) => <label key={key}>{label}<input type="number" step="any" required min={min} max={max} value={values[key]} onChange={event => set(key, event.target.value)}/></label>)}</div>
        <h2>Exact repricing scenario</h2>
        <div className="risk-lab-fields">
          <label>Spot shock (%)<input type="number" step="any" required value={values.spotShock} onChange={event => set('spotShock', event.target.value)}/></label>
          <label>Volatility shock (points)<input type="number" step="any" required value={values.volShock} onChange={event => set('volShock', event.target.value)}/></label>
        </div>
      </fieldset>
      <div className="risk-lab-run">
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Calculating…' : 'Calculate portfolio'}</button>
        {execution.error && <p role="alert">{execution.error}</p>}
        {stale && <p role="status">Inputs changed. Displayed exposures belong to the previous run. Recalculate to update.</p>}
        {snapshot && !stale && !busy && <p role="status">Portfolio and scenario calculated.</p>}
        {snapshot && !stale && !busy && <p><a href={`#${exposuresId}`}>View exposures ↓</a></p>}
      </div>
      <details className="risk-lab-evidence"><summary>Scope &amp; conventions</summary>
        <p>Homogeneous European vanilla book: a single underlying denominated in USD, one maturity and constant volatility, continuous rates and dividend yield, ACT/365F Theta. No market data is fetched.</p>
        <p>Changing a common input changes every position. Different underlyings, currencies, maturities and per-leg volatility are outside this pilot. No cross-currency or cross-underlying risk is added together.</p>
        <p>The scenario reprices the identical book at shocked spot and volatility. Both points must stay inside the engine's supported domain. It is a same-date theoretical mark change, not realized P&amp;L or terminal payoff.</p>
      </details>
    </section>
  </form>;
}
