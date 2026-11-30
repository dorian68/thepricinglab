import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { blackScholesOption, BLACK_SCHOLES_CONTRACT, normCdf, normPdf } from '../lib/blackScholes.mjs';
import './interviewDeskTools.css';

const DESKS = ['equity-derivatives', 'rates', 'market-risk'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CHF', 'JPY'];
const OPERATIONS = {
  add: { label: 'a + b', run: (a, b) => a + b },
  subtract: { label: 'a − b', run: (a, b) => a - b },
  multiply: { label: 'a × b', run: (a, b) => a * b },
  divide: { label: 'a ÷ b', run: (a, b) => { if (b === 0) throw new Error('Division by zero is undefined.'); return a / b; } },
  power: { label: 'a raised to b', run: (a, b) => a ** b },
  sqrt: { label: '√a', unary: true, run: Math.sqrt },
  ln: { label: 'ln(a)', unary: true, run: Math.log },
  exp: { label: 'exp(a)', unary: true, run: Math.exp },
  abs: { label: '|a|', unary: true, run: Math.abs },
  cdf: { label: 'N(a) · normal CDF', unary: true, run: normCdf },
  pdf: { label: 'φ(a) · normal density', unary: true, run: normPdf },
};
const METRICS = {
  price: ['Option premium', 'per option unit'],
  delta: ['Delta', 'option units per spot unit'],
  gamma: ['Gamma', 'delta per spot unit'],
  vega: ['Vega', 'per +1 volatility percentage point'],
  theta: ['Theta', 'per calendar day elapsed'],
  rho: ['Rho', 'per +1 rate percentage point'],
};
const metricUnit = (metric, currency) => metric === 'price' ? currency + ' per option unit'
  : metric === 'delta' ? 'option ' + currency + ' / spot ' + currency
  : metric === 'gamma' ? 'delta per ' + currency + ' spot unit'
  : currency + ' per option unit · ' + METRICS[metric][1];
const AXES = {
  'equity-derivatives': { spot: ['Spot', 'quote currency'], volatility: ['Annual volatility', '%'], maturityYears: ['Time to expiry', 'years · ACT/365F'], riskFreeRate: ['Risk-free rate', '% · continuous'] },
  rates: { yield: ['Annual effective yield', '%'], maturity: ['Time to maturity', 'years'] },
  'market-risk': { correlation: ['Correlation', '−1 to +1'] },
};
const fmt = value => {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e8 || Math.abs(value) < 1e-6)) return value.toExponential(6);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 8 }).format(Object.is(value, -0) ? 0 : value);
};
const mainFmt = value => {
  if (!Number.isFinite(value)) return '—';
  if (value !== 0 && (Math.abs(value) >= 1e6 || Math.abs(value) < 1e-5)) return value.toExponential(4);
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 }).format(value);
};
const numeric = (value, label, minimum = -Infinity, maximum = Infinity) => {
  if (String(value ?? '').trim() === '') throw new Error('Enter ' + label + '.');
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(label + ' must be a finite number.');
  if (number < minimum || number > maximum) throw new Error(label + ' must be between ' + minimum + ' and ' + maximum + '.');
  return number;
};
const positive = (value, label) => {
  const number = numeric(value, label);
  if (number <= 0) throw new Error(label + ' must be greater than zero.');
  return number;
};
const finiteResult = value => {
  if (!Number.isFinite(value)) throw new Error('This calculation has no finite real result. Check the inputs and operation.');
  return value;
};
const currencyOf = value => {
  if (!CURRENCIES.includes(value)) throw new Error('Choose the quote currency.');
  return value;
};

// Pure wrappers are exported for CLI checks. Percent inputs are human percentages.
export function evaluateDeskCalculation(values) {
  if (!Object.hasOwn(OPERATIONS, values.operation)) throw new Error('Choose a supported operation.');
  const operation = OPERATIONS[values.operation];
  const a = numeric(values.a, 'a');
  const b = operation.unary ? null : numeric(values.b, 'b');
  return { value: finiteResult(operation.run(a, b)), expression: operation.unary ? operation.label.replaceAll('(a)', '(' + fmt(a) + ')').replace('√a', '√(' + fmt(a) + ')').replace('|a|', '|' + fmt(a) + '|') : operation.label.replace(/^a/, '(' + fmt(a) + ')').replace(/\bb\b/g, '(' + fmt(b) + ')') };
}

export function calculateDeskOption(values) {
  if (!['call', 'put'].includes(values.optionType)) throw new Error('Choose a European call or put.');
  if (!['years', 'days'].includes(values.timeUnit)) throw new Error('Choose years or calendar days for expiry.');
  const limits = BLACK_SCHOLES_CONTRACT.limits;
  const maturity = numeric(values.maturity, 'time to expiry', 0, values.timeUnit === 'days' ? 365 * limits.maxMaturityYears : limits.maxMaturityYears);
  const inputs = {
    optionType: values.optionType,
    spot: numeric(values.spot, 'spot', limits.minSpot, limits.maxSpot),
    strike: numeric(values.strike, 'strike', limits.minStrike, limits.maxStrike),
    maturityYears: values.timeUnit === 'days' ? maturity / 365 : maturity,
    volatility: numeric(values.volatility, 'annual volatility (%)', 0, limits.maxVolatility * 100) / 100,
    riskFreeRate: numeric(values.rate, 'risk-free rate (%)', limits.minRate * 100, limits.maxRate * 100) / 100,
    dividendYield: numeric(values.dividend, 'dividend yield (%)', limits.minRate * 100, limits.maxRate * 100) / 100,
  };
  const result = blackScholesOption(inputs);
  [result.price, ...Object.values(result.greeks)].forEach(finiteResult);
  return { desk: 'equity-derivatives', inputs, currency: currencyOf(values.currency), ...result };
}

export function calculateDeskRates(values) {
  if (!['pv', 'yield'].includes(values.mode)) throw new Error('Choose present value or yield inversion.');
  const notional = positive(values.notional, 'redemption amount');
  const maturity = positive(values.maturity, 'time to maturity in years');
  let yieldRate; let presentValue;
  if (values.mode === 'yield') {
    presentValue = positive(values.price, 'present value');
    yieldRate = finiteResult(Math.expm1((Math.log(notional) - Math.log(presentValue)) / maturity));
    if (yieldRate <= -1) throw new Error('The implied yield is below the supported numerical range.');
  } else {
    yieldRate = numeric(values.yield, 'annual effective yield (%)') / 100;
    if (yieldRate <= -1) throw new Error('Annual effective yield must be greater than −100%.');
    presentValue = finiteResult(notional * Math.exp(-maturity * Math.log1p(yieldRate)));
    if (presentValue <= 0) throw new Error('The present value is below the supported numerical range.');
  }
  return { desk: 'rates', currency: currencyOf(values.currency), notional, maturity, yieldRate, presentValue };
}

export function calculateDeskRisk(values) {
  const exposure1 = numeric(values.exposure1, 'signed exposure 1');
  const exposure2 = numeric(values.exposure2, 'signed exposure 2');
  const volatility1 = numeric(values.volatility1, 'horizon volatility 1 (%)', 0) / 100;
  const volatility2 = numeric(values.volatility2, 'horizon volatility 2 (%)', 0) / 100;
  const correlation = numeric(values.correlation, 'correlation', -1, 1);
  const z = positive(values.z, 'normal quantile z');
  const x = finiteResult(exposure1 * volatility1);
  const y = finiteResult(exposure2 * volatility2);
  // Equivalent to sqrt(x²+y²+2ρxy), stable even with an exact offsetting hedge.
  const standardDeviation = finiteResult(Math.hypot(x + correlation * y, Math.sqrt(Math.max(0, 1 - correlation ** 2)) * y));
  return { desk: 'market-risk', currency: currencyOf(values.currency), exposure1, exposure2, volatility1, volatility2, correlation, z, x, y, standardDeviation, valueAtRisk: finiteResult(z * standardDeviation) };
}

export function buildDeskSensitivity(model, settings) {
  if (!model) throw new Error('Run your manual model before plotting.');
  const axis = settings.axis;
  if (!Object.hasOwn(AXES[model.desk], axis)) throw new Error('Choose a supported sensitivity axis.');
  const lower = numeric(settings.lower, 'range start');
  const upper = numeric(settings.upper, 'range end');
  if (upper <= lower) throw new Error('Range end must be greater than range start.');
  const metric = model.desk === 'equity-derivatives' ? settings.metric : model.desk === 'rates' ? 'presentValue' : 'valueAtRisk';
  if (model.desk === 'equity-derivatives' && !Object.hasOwn(METRICS, metric)) throw new Error('Choose a supported metric.');
  const points = Array.from({ length: 41 }, (_, index) => {
    const x = lower + (upper - lower) * index / 40;
    let y;
    if (model.desk === 'equity-derivatives') {
      const inputs = { ...model.inputs, [axis]: ['volatility', 'riskFreeRate'].includes(axis) ? x / 100 : x };
      const result = blackScholesOption(inputs);
      y = metric === 'price' ? result.price : result.greeks[metric];
    } else if (model.desk === 'rates') {
      const yieldRate = axis === 'yield' ? x / 100 : model.yieldRate;
      const maturity = axis === 'maturity' ? x : model.maturity;
      if (yieldRate <= -1 || maturity < 0) throw new Error('Use yields above −100% and non-negative maturities.');
      y = model.notional * Math.exp(-maturity * Math.log1p(yieldRate));
    } else {
      if (x < -1 || x > 1) throw new Error('Correlation must remain between −1 and +1.');
      y = model.z * Math.hypot(model.x + x * model.y, Math.sqrt(Math.max(0, 1 - x ** 2)) * model.y);
    }
    return { x, y: finiteResult(y) };
  });
  return { points, axis, metric, currency: model.currency, desk: model.desk };
}

const blankDraft = desk => ({
  tab: 'bench',
  origin: 'manual',
  calculator: { a: '', b: '', operation: 'add' },
  option: { optionType: '', currency: '', spot: '', strike: '', volatility: '', maturity: '', timeUnit: 'years', rate: '', dividend: '' },
  rates: { mode: 'pv', currency: '', notional: '', maturity: '', yield: '', price: '' },
  risk: { currency: '', exposure1: '', exposure2: '', volatility1: '', volatility2: '', correlation: '', z: '' },
  sensitivity: { axis: Object.keys(AXES[desk])[0], metric: 'price', lower: '', upper: '' },
});
function restoreDraft(key, desk) {
  const empty = blankDraft(desk);
  if (!key || typeof window === 'undefined') return empty;
  try {
    let saved = JSON.parse(localStorage.getItem(key));
    if (!saved && key.includes('tpl.interview.desk-tools.v2:')) saved = JSON.parse(localStorage.getItem(key.replace('tpl.interview.desk-tools.v2:', 'tpl.interview.desk-tools.v1:')));
    if (![1, 2].includes(saved?.version) || saved.desk !== desk) return empty;
    // Read only expected string fields. Never restore computed values or executable text.
    for (const section of ['calculator', 'option', 'rates', 'risk', 'sensitivity']) {
      for (const field of Object.keys(empty[section])) {
        if (typeof saved.draft?.[section]?.[field] === 'string') empty[section][field] = saved.draft[section][field].slice(0, 80);
      }
    }
    if (['bench', 'greeks', 'calculator', 'formulas'].includes(saved.draft?.tab)) empty.tab = saved.draft.tab;
    if (saved.draft?.tab === 'model') empty.tab = 'bench';
    if (saved.draft?.tab === 'sensitivity') empty.tab = 'greeks';
    if (saved.draft?.origin === 'example') empty.origin = 'example';
    if (!Object.hasOwn(OPERATIONS, empty.calculator.operation)) empty.calculator.operation = 'add';
    if (!Object.hasOwn(AXES[desk], empty.sensitivity.axis)) empty.sensitivity.axis = Object.keys(AXES[desk])[0];
    if (!Object.hasOwn(METRICS, empty.sensitivity.metric)) empty.sensitivity.metric = 'price';
    if (!['pv', 'yield'].includes(empty.rates.mode)) empty.rates.mode = 'pv';
    if (!['years', 'days'].includes(empty.option.timeUnit)) empty.option.timeUnit = 'years';
  } catch { /* An unavailable or invalid draft never prevents use of the tools. */ }
  return empty;
}

function NumberField({ label, value, onChange, unit, min, max, visualLabel, suffix, compact = false }) {
  const fieldId = useId();
  return <label className={'idt-field' + (compact ? ' idt-compact-field' : '')}><span>{visualLabel || label}</span><div className="idt-input-wrap"><input aria-label={'Working tools ' + label} aria-describedby={unit ? fieldId : undefined} type="number" step="any" required value={value} onChange={event => onChange(event.target.value)} min={min} max={max}/>{suffix && <span className="idt-input-suffix" aria-hidden="true">{suffix}</span>}</div>{unit && <small id={fieldId} className={compact ? 'idt-sr-only' : undefined}>{unit}</small>}</label>;
}
function ChoiceField({ label, value, onChange, children, visualLabel }) {
  return <label className="idt-field"><span>{visualLabel || label}</span><select aria-label={'Working tools ' + label} required value={value} onChange={event => onChange(event.target.value)}>{children}</select></label>;
}
function CurrencyField({ value, onChange, compact = false }) {
  return <ChoiceField label="Quote currency" visualLabel={compact ? 'Currency' : undefined} value={value} onChange={onChange}><option value="">{compact ? '—' : 'Currency'}</option>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</ChoiceField>;
}
const Metric = ({ label, value, unit }) => <div><dt>{label}</dt><dd><strong>{fmt(value)}</strong><span>{unit}</span></dd></div>;

function SensitivityFigure({ plot, model, id, illustrative = false, compact = false, evidence = true }) {
  const figureRef = useRef(null);
  const [width, setWidth] = useState(640);
  const [inspected, setInspected] = useState(null);
  useEffect(() => {
    if (!figureRef.current) return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(260, entries[0].contentRect.width)));
    observer.observe(figureRef.current);
    return () => observer.disconnect();
  }, []);
  const { points } = plot;
  const xMin = points[0].x, xMax = points.at(-1).x;
  const values = points.map(point => point.y);
  const min = Math.min(...values), max = Math.max(...values);
  const margin = Math.max((max - min) * .1, Math.max(Math.abs(min), Math.abs(max)) * .02, 1e-10);
  const yMin = min >= 0 ? Math.max(0, min - margin) : min - margin, yMax = max + margin;
  const left = compact ? 42 : 64, right = width - 14, top = compact ? 16 : 20, bottom = compact ? 112 : illustrative ? 164 : 198;
  const height = bottom + (compact ? 26 : 55);
  const tick = value => value !== 0 && (Math.abs(value) >= 1e5 || Math.abs(value) < .001) ? value.toExponential(1) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value);
  const mapX = x => left + (x - xMin) / (xMax - xMin) * (right - left);
  const mapY = y => bottom - (y - yMin) / (yMax - yMin) * (bottom - top);
  const line = points.map((point, index) => (index ? 'L' : 'M') + mapX(point.x).toFixed(2) + ',' + mapY(point.y).toFixed(2)).join(' ');
  const [axisLabel, axisUnit] = AXES[plot.desk][plot.axis];
  const metricLabel = plot.desk === 'rates' ? 'Present value' : plot.desk === 'market-risk' ? 'Value at Risk' : METRICS[plot.metric][0];
  const valueUnit = plot.desk === 'equity-derivatives' ? metricUnit(plot.metric, plot.currency) : plot.currency;
  const chartTitle = compact ? model.desk === 'equity-derivatives' ? (model.inputs.optionType === 'put' ? 'Put' : 'Call') + ' price vs. spot' : model.desk === 'rates' ? 'Present value vs. yield' : 'VaR vs. correlation' : metricLabel + ' across ' + axisLabel.toLowerCase();
  const baseX = model.desk === 'equity-derivatives' ? model.inputs[plot.axis] * (['volatility', 'riskFreeRate'].includes(plot.axis) ? 100 : 1) : model.desk === 'rates' ? plot.axis === 'yield' ? model.yieldRate * 100 : model.maturity : model.correlation;
  const baseY = model.desk === 'equity-derivatives' ? plot.metric === 'price' ? model.price : model.greeks[plot.metric] : model.desk === 'rates' ? model.presentValue : model.valueAtRisk;
  const point = inspected === null ? { x: baseX, y: baseY } : points[Math.min(inspected, points.length - 1)];
  const pointVisible = point.x >= xMin && point.x <= xMax && point.y >= yMin && point.y <= yMax;
  const pointerMove = event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * width / bounds.width;
    setInspected(Math.max(0, Math.min(40, Math.round((x - left) / (right - left) * 40))));
  };
  const inspectKey = event => {
    if (event.key === 'Escape') { setInspected(null); return; }
    const current = inspected ?? Math.max(0, Math.min(40, Math.round((baseX - xMin) / (xMax - xMin) * 40)));
    let next;
    if (event.key === 'ArrowRight') next = Math.min(40, current + 1);
    else if (event.key === 'ArrowLeft') next = Math.max(0, current - 1);
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = 40;
    else return;
    event.preventDefault(); setInspected(next);
  };
  return <figure className={'idt-figure' + (illustrative ? ' idt-preview-figure' : '') + (compact ? ' idt-reference-chart' : '')} data-illustrative={illustrative ? 'true' : undefined} ref={figureRef}>
    <figcaption id={id}>{compact ? <><strong>{chartTitle}</strong>{illustrative && <span>Illustrative curve</span>}</> : <><div><span className="idt-kicker">{illustrative ? 'Illustrative curve' : 'Live sensitivity'}</span><strong>{metricLabel} <em>across {axisLabel.toLowerCase()}.</em></strong></div><span>{valueUnit}</span></>}</figcaption>
    {!illustrative && <div className={'idt-inspection' + (compact ? ' idt-sr-only' : '')}><span>{inspected === null ? 'Your assumption' : 'Inspecting curve'}</span><output aria-live="polite">{axisLabel} {fmt(point.x)} {axisUnit} <b>→ {fmt(point.y)}</b></output></div>}
    <div className="idt-chart-focus" role={illustrative ? undefined : 'group'} tabIndex={illustrative ? undefined : 0} aria-label={illustrative ? undefined : 'Inspect the sensitivity curve'} aria-describedby={illustrative ? undefined : id + '-keys'} onKeyDown={illustrative ? undefined : inspectKey}>
      <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-labelledby={id} aria-describedby={id + '-description'} onPointerMove={illustrative ? undefined : pointerMove} onPointerLeave={illustrative ? undefined : () => setInspected(null)}>
        <desc id={id + '-description'}>{'41 recalculated model points, with all other manually entered inputs held fixed. Start ' + fmt(points[0].y) + ', end ' + fmt(points.at(-1).y) + (evidence ? '. Full numerical table below.' : '. More metrics and the full numerical table are available in the next tab.')}</desc>
        <defs><marker id={id + '-axis-arrow'} markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0 5 2.5 0 5Z" fill="var(--idt-muted)"/></marker><linearGradient id={id + '-wash'} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity={compact ? '.4' : '.13'}/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
        {[0, .25, .5, .75, 1].map(fraction => { const y = yMin + fraction * (yMax - yMin); return <g key={fraction}><line x1={left} x2={right} y1={mapY(y)} y2={mapY(y)} className="idt-grid-line"/><text x={left - 12} y={mapY(y) + 4} textAnchor="end">{tick(y)}</text></g>; })}
        {compact && <g className="idt-chart-axes"><line x1={left} x2={right + 4} y1={bottom} y2={bottom} markerEnd={'url(#' + id + '-axis-arrow)'}/><line x1={left} x2={left} y1={bottom} y2={top - 8} markerEnd={'url(#' + id + '-axis-arrow)'}/></g>}
        <path d={line + 'L' + right + ',' + bottom + 'L' + left + ',' + bottom + 'Z'} fill={'url(#' + id + '-wash)'} className="idt-plot-wash"/>
        <path d={line} className="idt-plot-line"/>
        {!illustrative && pointVisible && <g><line className="idt-cursor-line" x1={mapX(point.x)} x2={mapX(point.x)} y1={top} y2={bottom}/>{compact && <line className="idt-cursor-line" x1={left} x2={mapX(point.x)} y1={mapY(point.y)} y2={mapY(point.y)}/>}<circle className="idt-current-halo" cx={mapX(point.x)} cy={mapY(point.y)} r="10"/><circle className="idt-current-point" cx={mapX(point.x)} cy={mapY(point.y)} r="4"/></g>}
        {[xMin, (xMin + xMax) / 2, xMax].map((x, index) => <text key={index} x={mapX(x)} y={bottom + (compact ? 20 : 24)} textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{tick(x)}</text>)}
        {compact ? <><text x={left - 10} y={top - 8} textAnchor="end">{model.desk === 'equity-derivatives' ? model.inputs.optionType === 'put' ? 'P' : 'C' : model.desk === 'rates' ? 'PV' : 'VaR'}</text><text x={right + 5} y={bottom + 9} textAnchor="end">{model.desk === 'equity-derivatives' ? 'S' : model.desk === 'rates' ? 'y' : 'ρ'}</text></> : <text x={(left + right) / 2} y={height - 6} textAnchor="middle">{axisLabel} ({axisUnit})</text>}
      </svg>
    </div>
    {illustrative ? <p className={compact ? 'idt-illustration-note' : 'idt-note'}>Illustrative inputs: {model.desk === 'equity-derivatives' ? 'European call · strike 100 · volatility 24% · 0.75 years · r 3% · q 1% · USD.' : model.desk === 'rates' ? 'Redemption EUR 1,000 · 3 years · annual effective yield 4.2%.' : 'USD exposures +1,500,000 / −1,000,000 · horizon volatility 1.2% / 2% · normal z 2.326347874.'} Enter your own inputs or load this example to activate the live model.</p> : <><p className={compact ? 'idt-sr-only' : 'idt-note'} id={id + '-keys'}>Hover or use ← / → to inspect. Esc returns to your input. No market feed.</p>
    {evidence && <div className="idt-data"><div className="idt-data-heading"><h4>Numerical evidence</h4><span>41 repriced points</span></div><div className="idt-table-scroll" tabIndex={0} role="region" aria-label="Sensitivity data"><table><caption>{metricLabel + ' by ' + axisLabel + ' · other inputs fixed'}</caption><thead><tr><th scope="col">{axisLabel} ({axisUnit})</th><th scope="col">{metricLabel}</th><th scope="col">Change vs your input</th></tr></thead><tbody>{points.map((row, index) => <tr key={index}><td>{fmt(row.x)}</td><td>{fmt(row.y)}</td><td>{fmt(row.y - baseY)}</td></tr>)}</tbody></table></div></div>}</>}
  </figure>;
}

const FORMULAS = {
  'equity-derivatives': [
    ['European Black–Scholes–Merton', 'd₁ = [ln(S/K) + (r − q + σ²/2)T] / (σ√T)\nd₂ = d₁ − σ√T\nC = S exp(−qT) N(d₁) − K exp(−rT) N(d₂)\nP = K exp(−rT) N(−d₂) − S exp(−qT) N(−d₁)', 'T > 0 and σ > 0. Continuous r and q, annual σ, European exercise. N is the standard normal CDF; φ is its density.'],
    ['Delta and Gamma', 'Δcall = exp(−qT) N(d₁)\nΔput = exp(−qT) [N(d₁) − 1]\nΓ = exp(−qT) φ(d₁) / (Sσ√T)', 'Delta is option-price change per one spot unit. Gamma is delta change per one spot unit.'],
    ['Vega, daily Theta and Rho', 'Vega₁pp = S exp(−qT) φ(d₁)√T / 100\nΘcall/day = [−S exp(−qT)φ(d₁)σ/(2√T) − rK exp(−rT)N(d₂) + qS exp(−qT)N(d₁)] / 365\nΘput/day = [−S exp(−qT)φ(d₁)σ/(2√T) + rK exp(−rT)N(−d₂) − qS exp(−qT)N(−d₁)] / 365\nRhocall,₁pp = KT exp(−rT)N(d₂) / 100\nRhoput,₁pp = −KT exp(−rT)N(−d₂) / 100', 'Vega and Rho use a +1 percentage-point change. Theta is per calendar day elapsed, with ACT/365F. These are local derivatives, not exact finite-shock P&L.'],
    ['Parity and stock hedge', 'C − P = S exp(−qT) − K exp(−rT)\nF = S exp[(r − q)T]\nStock hedge = −n × m × Δ', 'n is the signed number of contracts (negative for short), m the units per contract. Prices and Greeks above are per option unit.'],
  ],
  rates: [
    ['Zero-coupon present value', 'PV = N / (1 + y)ᵀ', 'N is the redemption amount, y the annual effective yield as a decimal, and T the time in years. Requires y > −1. This is annual compounding, not the continuous-rate convention of the option pricer.'],
    ['Yield inversion', 'y = (N / PV)^(1/T) − 1', 'N > 0, PV > 0 and T > 0. Enter a percent yield into the tool; the calculation converts it to a decimal.'],
    ['Yield sensitivity', 'dPV/dy = −T × N / (1 + y)^(T+1)', 'The derivative here is per +1.00 decimal yield. For +1 percentage point, multiply by 0.01. Finite shocks are repriced exactly by the sensitivity tool.'],
  ],
  'market-risk': [
    ['Signed risk contributions', 'x = exposure₁ × σ₁\ny = exposure₂ × σ₂', 'Exposures are signed currency sensitivities. Both volatilities must be measured over the same horizon. Do not drop the sign of a short position.'],
    ['Delta-normal aggregation', 'σportfolio = √(x² + y² + 2ρxy)\nVaR = z × σportfolio', 'ρ must lie between −1 and +1, and z is the positive one-sided standard normal quantile. The tool applies no horizon scaling and assumes zero-mean, linear, jointly normal P&L.'],
    ['Normal quantile convention', 'N(z) = confidence level', 'The calculator includes the normal CDF to check a manually chosen z. VaR is a loss threshold under this model, not a maximum loss or a guarantee.'],
  ],
};

const EXAMPLES = {
  'equity-derivatives': { optionType: 'call', currency: 'USD', spot: '105', strike: '100', volatility: '24', maturity: '0.75', timeUnit: 'years', rate: '3', dividend: '1' },
  rates: { mode: 'pv', currency: 'EUR', notional: '1000', maturity: '3', yield: '4.2', price: '' },
  'market-risk': { currency: 'USD', exposure1: '1500000', exposure2: '-1000000', volatility1: '1.2', volatility2: '2', correlation: '0.35', z: '2.3263478740408408' },
};
const deskSection = desk => desk === 'rates' ? 'rates' : desk === 'market-risk' ? 'risk' : 'option';
function modelReadiness(desk, draft) {
  const section = deskSection(desk);
  const fields = desk === 'rates' ? ['currency', 'notional', 'maturity', draft.rates.mode === 'yield' ? 'price' : 'yield'] : desk === 'market-risk' ? ['currency', 'exposure1', 'exposure2', 'volatility1', 'volatility2', 'correlation', 'z'] : ['optionType', 'currency', 'spot', 'strike', 'volatility', 'maturity', 'rate', 'dividend'];
  return fields.every(field => String(draft[section][field] ?? '').trim() !== '');
}
function modelAxisValue(model, axis) {
  return model.desk === 'equity-derivatives' ? model.inputs[axis] * (['volatility', 'riskFreeRate'].includes(axis) ? 100 : 1) : model.desk === 'rates' ? axis === 'yield' ? model.yieldRate * 100 : model.maturity : model.correlation;
}
function automaticRange(model, axis) {
  const center = modelAxisValue(model, axis);
  if (model.desk === 'market-risk') return [-1, 1];
  if (model.desk === 'rates') return axis === 'yield' ? [Math.max(-99.999999, center - Math.max(Math.abs(center) * .4, 3)), center + Math.max(Math.abs(center) * .4, 3)] : [Math.max(0, center * .25), center * 1.75 + .25];
  if (axis === 'spot') return [Math.max(1e-8, center * .65), Math.min(1e12, center * 1.35)];
  if (axis === 'volatility') return [Math.max(0, center - 15), Math.min(500, center + 15)];
  if (axis === 'riskFreeRate') return [Math.max(-100, center - 3), Math.min(100, center + 3)];
  return [Math.max(0, center * .25), Math.min(30, center * 1.75 + .25)];
}

/** No task, ticket, answer or callback is accepted. Only manual hypotheses persist. */
export default function InterviewDeskTools({ storageKey, desk = 'equity-derivatives' }) {
  const currentDesk = DESKS.includes(desk) ? desk : 'equity-derivatives';
  const key = typeof storageKey === 'string' && storageKey ? 'tpl.interview.desk-tools.v2:' + storageKey : null;
  const scope = currentDesk + ':' + (key || 'session');
  const [record, setRecord] = useState(() => ({ scope, draft: restoreDraft(key, currentDesk) }));
  const [calculatorResult, setCalculatorResult] = useState(null);
  const [calculatorError, setCalculatorError] = useState('');
  const [modelCheck, setModelCheck] = useState(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const id = useId();
  const tabRefs = useRef([]);
  const calculatorRegion = useRef(null);
  const draft = record.scope === scope ? record.draft : blankDraft(currentDesk);
  const activeTab = draft.tab;
  const modelName = currentDesk === 'equity-derivatives' ? 'Black–Scholes' : currentDesk === 'rates' ? 'Zero-coupon' : 'Risk';
  const detailName = currentDesk === 'equity-derivatives' ? 'Greeks' : currentDesk === 'rates' ? 'Sensitivities' : 'Contributions';
  const tabs = [['bench', modelName], ['greeks', detailName], ['formulas', 'Formulas']];
  const detailView = activeTab === 'greeks';
  const chartSettings = useMemo(() => detailView ? { ...draft.sensitivity, metric: currentDesk === 'equity-derivatives' && draft.sensitivity.metric === 'price' ? 'delta' : draft.sensitivity.metric } : { axis: Object.keys(AXES[currentDesk])[0], metric: 'price', lower: '', upper: '' }, [detailView, currentDesk, draft.sensitivity]);
  const section = deskSection(currentDesk);
  const modelState = useMemo(() => {
    if (!modelReadiness(currentDesk, { option: draft.option, rates: draft.rates, risk: draft.risk })) return { value: null, error: '' };
    try { return { value: currentDesk === 'rates' ? calculateDeskRates(draft.rates) : currentDesk === 'market-risk' ? calculateDeskRisk(draft.risk) : calculateDeskOption(draft.option), error: '' }; }
    catch (error) { return { value: null, error: error.message }; }
  }, [currentDesk, draft.option, draft.rates, draft.risk]);
  const model = modelState.value;
  const illustration = useMemo(() => {
    const example = EXAMPLES[currentDesk];
    const sample = currentDesk === 'rates' ? calculateDeskRates(example) : currentDesk === 'market-risk' ? calculateDeskRisk(example) : calculateDeskOption(example);
    const axis = chartSettings.axis;
    const range = automaticRange(sample, axis);
    return { model: sample, plot: buildDeskSensitivity(sample, { axis, metric: chartSettings.metric, lower: String(range[0]), upper: String(range[1]) }) };
  }, [currentDesk, chartSettings]);
  const plotState = useMemo(() => {
    if (!model) return { value: null, error: '', range: null };
    const range = automaticRange(model, chartSettings.axis);
    try { return { value: buildDeskSensitivity(model, { ...chartSettings, lower: chartSettings.lower.trim() || String(range[0]), upper: chartSettings.upper.trim() || String(range[1]) }), error: '', range }; }
    catch (error) { return { value: null, error: error.message, range }; }
  }, [model, chartSettings]);
  const primary = currentDesk === 'rates' && draft.rates.mode === 'yield' ? { label: 'Annual effective yield', value: model?.yieldRate * 100, unit: '% · annual compounding', accessible: 'Live annual effective yield' } : currentDesk === 'rates' ? { label: 'Present value', value: model?.presentValue, unit: model?.currency || 'quote currency', accessible: 'Live present value' } : currentDesk === 'market-risk' ? { label: 'Value at Risk', value: model?.valueAtRisk, unit: model?.currency || 'quote currency', accessible: 'Live Value at Risk' } : { label: 'Option premium', value: model?.price, unit: (model?.currency || 'quote currency') + ' per option unit', accessible: 'Live option premium' };
  useEffect(() => {
    if (record.scope === scope) return;
    setRecord({ scope, draft: restoreDraft(key, currentDesk) }); setCalculatorResult(null); setCalculatorError(''); setModelCheck(null);
  }, [scope, record.scope, key, currentDesk]);
  useEffect(() => {
    if (!key || record.scope !== scope) return;
    try { localStorage.setItem(key, JSON.stringify({ version: 2, desk: currentDesk, draft: record.draft })); setSaveFailed(false); }
    catch { setSaveFailed(true); }
  }, [key, scope, currentDesk, record]);
  const update = (group, name, value) => {
    setModelCheck(null);
    setRecord(previous => { const data = previous.scope === scope ? previous.draft : blankDraft(currentDesk); return { scope, draft: { ...data, origin: group === 'sensitivity' || group === 'calculator' ? data.origin : 'manual', [group]: { ...data[group], [name]: value } } }; });
    if (group === 'calculator') { setCalculatorResult(null); setCalculatorError(''); }
  };
  const selectTab = tab => setRecord(previous => ({ scope, draft: { ...(previous.scope === scope ? previous.draft : blankDraft(currentDesk)), tab } }));
  const tabKey = (event, index) => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault(); selectTab(tabs[next][0]); tabRefs.current[next]?.focus();
  };
  const loadExample = () => {
    const empty = blankDraft(currentDesk);
    const data = { ...draft, tab: 'bench', origin: 'example', sensitivity: empty.sensitivity, [section]: { ...empty[section], ...EXAMPLES[currentDesk] } };
    setRecord({ scope, draft: data }); setModelCheck(null);
  };
  const clearModel = () => {
    const empty = blankDraft(currentDesk);
    setRecord(previous => ({ scope, draft: { ...previous.draft, origin: 'manual', [section]: empty[section], sensitivity: empty.sensitivity } }));
    setModelCheck(null);
  };
  const clearCalculator = () => {
    setRecord(previous => ({ scope, draft: { ...previous.draft, calculator: blankDraft(currentDesk).calculator, tab: 'calculator' } }));
    setCalculatorResult(null); setCalculatorError('');
  };
  const field = (group, name, label, unit, min, max, extra = {}) => <NumberField key={name} label={label} unit={unit} value={draft[group][name]} min={min} max={max} onChange={value => update(group, name, value)} {...extra}/>;
  const scrub = value => {
    const formatted = Number(value).toPrecision(10);
    const axis = draft.sensitivity.axis;
    const target = currentDesk === 'market-risk' ? 'correlation' : currentDesk === 'rates' ? axis === 'yield' ? 'yield' : 'maturity' : axis === 'spot' ? 'spot' : axis === 'volatility' ? 'volatility' : axis === 'riskFreeRate' ? 'rate' : 'maturity';
    const nextValue = currentDesk === 'equity-derivatives' && axis === 'maturityYears' && draft.option.timeUnit === 'days' ? String(Number(formatted) * 365) : formatted;
    setRecord(previous => ({ scope, draft: { ...previous.draft, origin: 'manual', [section]: { ...previous.draft[section], [target]: nextValue }, sensitivity: { ...previous.draft.sensitivity, lower: previous.draft.sensitivity.lower || String(plotState.value.points[0].x), upper: previous.draft.sensitivity.upper || String(plotState.value.points.at(-1).x) } } }));
  };
  const compactField = (name, label, symbol, text, unit, suffix, min, max) => field(section, name, label, unit, min, max, { compact: true, suffix, visualLabel: <><span aria-hidden="true">{symbol}</span><span className="idt-sr-only">{text}</span></> });
  const checkModel = event => {
    event.preventDefault();
    try {
      if (currentDesk === 'equity-derivatives') calculateDeskOption(draft.option);
      else if (currentDesk === 'rates') calculateDeskRates(draft.rates);
      else calculateDeskRisk(draft.risk);
      setModelCheck({ confirmation: 'Calculated from your manual inputs.' });
    } catch (error) { setModelCheck({ error: error.message }); }
  };
  const second = currentDesk === 'equity-derivatives' ? { label: 'Delta', symbol: 'Δ', value: model?.greeks.delta, unit: 'option ' + (model?.currency || 'currency') + ' / spot ' + (model?.currency || 'currency'), accessible: 'Live delta' } : currentDesk === 'rates' ? draft.rates.mode === 'yield' ? { label: 'Present value', symbol: 'PV', value: model?.presentValue, unit: model?.currency || 'currency', accessible: 'Live present value' } : { label: 'Yield', symbol: 'y', value: model?.yieldRate * 100, unit: '% · annual effective', accessible: 'Live annual effective yield' } : { label: 'P&L standard deviation', symbol: 'σ', value: model?.standardDeviation, unit: model?.currency || 'currency', accessible: 'Live P&L standard deviation' };
  const primarySymbol = currentDesk === 'equity-derivatives' ? draft.option.optionType === 'put' ? 'P' : draft.option.optionType === 'call' ? 'C' : 'V' : currentDesk === 'rates' ? draft.rates.mode === 'yield' ? 'y' : 'PV' : 'VaR';
  const renderParameters = () => <>
    {currentDesk === 'equity-derivatives' ? <>
      <div className="idt-option-type idt-field-grid">
        <ChoiceField label="European option" visualLabel="Type" value={draft.option.optionType} onChange={value => update('option', 'optionType', value)}><option value="">Choose</option><option value="call">Call</option><option value="put">Put</option></ChoiceField>
        <CurrencyField compact value={draft.option.currency} onChange={value => update('option', 'currency', value)}/>
      </div>
      <div className="idt-option-values idt-field-grid">
        {compactField('spot', 'Spot', 'S', 'spot', 'quote currency per underlying unit', null, 1e-8)}
        {compactField('strike', 'Strike', 'K', 'strike', 'quote currency per underlying unit', null, 1e-8)}
        {compactField('volatility', 'Annual volatility', 'σ', 'vol', 'annual volatility in percent', '%', 0, 500)}
        {compactField('maturity', 'Time to expiry', 'T', 'expiry', draft.option.timeUnit === 'days' ? 'calendar days · ACT/365F' : 'years · ACT/365F', draft.option.timeUnit === 'days' ? 'd' : 'yr', 0)}
        {compactField('rate', 'Risk-free rate', 'r', 'rate', 'percent · continuously compounded', '%', -100, 100)}
        {compactField('dividend', 'Dividend yield', 'q', 'dividend', 'percent · continuous dividend yield', '%', -100, 100)}
      </div>
    </> : <div className="idt-field-grid">
      {currentDesk === 'rates' ? <>
        <ChoiceField label="Solve for" value={draft.rates.mode} onChange={value => update('rates', 'mode', value)}><option value="pv">Present value</option><option value="yield">Annual yield</option></ChoiceField>
        {field('rates', 'notional', 'Redemption amount', 'quote currency', 0, undefined, { compact: true })}
        {field('rates', 'maturity', 'Time to maturity', 'years', 0, undefined, { compact: true, suffix: 'yr' })}
        {draft.rates.mode === 'yield' ? field('rates', 'price', 'Present value', 'quote currency', 0, undefined, { compact: true }) : field('rates', 'yield', 'Annual effective yield', 'percent · annual compounding', undefined, undefined, { compact: true, suffix: '%' })}
      </> : <>
        {field('risk', 'exposure1', 'Signed exposure 1', 'quote currency', undefined, undefined, { compact: true })}
        {field('risk', 'volatility1', 'Horizon volatility 1', 'percent · common horizon', 0, undefined, { compact: true, suffix: '%' })}
        {field('risk', 'exposure2', 'Signed exposure 2', 'quote currency', undefined, undefined, { compact: true })}
        {field('risk', 'volatility2', 'Horizon volatility 2', 'percent · common horizon', 0, undefined, { compact: true, suffix: '%' })}
        {field('risk', 'correlation', 'Correlation', 'between −1 and +1', -1, 1, { compact: true })}
        {field('risk', 'z', 'Normal quantile z', 'positive one-sided normal quantile', 0, undefined, { compact: true })}
      </>}
    </div>}
    <div className="idt-model-conventions">
      {currentDesk !== 'equity-derivatives' && <CurrencyField value={draft[section].currency} onChange={value => update(section, 'currency', value)}/>}
      {currentDesk === 'equity-derivatives' && <ChoiceField label="Expiry input unit" value={draft.option.timeUnit} onChange={value => update('option', 'timeUnit', value)}><option value="years">Years</option><option value="days">Days / 365</option></ChoiceField>}
    </div>
  </>;
  const icon = tab => tab === 'bench' ? null : tab === 'greeks' ? <span className="idt-tab-symbol" aria-hidden="true">Σ</span> : tab === 'calculator' ? <svg viewBox="0 0 18 18" aria-hidden="true"><rect x="3.5" y="1.8" width="11" height="14.4" rx="1.7"/><path d="M6 5.5h6M6 8.5h1m3 0h1m-5 3h1m3 0h1m-5 3h1m3 0h1"/></svg> : <span className="idt-tab-symbol idt-function-symbol" aria-hidden="true">ƒ(x)</span>;
  const openCalculator = () => { selectTab('calculator'); requestAnimationFrame(() => calculatorRegion.current?.querySelector('input')?.focus()); };
  return <section className="idt-workspace idt-reference-tools idt-final-reference" aria-label="Working tools" data-interview-desk-tools>
    <div className="idt-tools-line"><span>Tools</span><div className="idt-tabs" role="tablist" aria-label="Working tool">{tabs.map(([tab, label], index) => <button type="button" key={tab} ref={element => { tabRefs.current[index] = element; }} role="tab" id={id + '-tab-' + tab} aria-selected={activeTab === tab} aria-controls={id + '-panel'} tabIndex={activeTab === tab || activeTab === 'calculator' && index === 0 ? 0 : -1} onKeyDown={event => tabKey(event, index)} onClick={() => selectTab(tab)}><span>{label}</span></button>)}</div></div>
    <div className="idt-tabpanel" role="tabpanel" id={id + '-panel'} aria-labelledby={id + '-tab-' + (activeTab === 'calculator' ? 'bench' : activeTab)} tabIndex={0} hidden={activeTab === 'calculator'}>
      {(activeTab === 'bench' || detailView) && <>
        <form className="idt-model-card" onSubmit={checkModel}>
          <div className="idt-model-card-heading"><h3>{modelName === 'Risk' ? 'Risk aggregation' : modelName}</h3><span className="idt-model-independence" title="Independent sandbox · manual inputs"><span className="idt-sr-only">Independent sandbox · manual inputs</span><span aria-hidden="true">ⓘ</span></span></div>
          {renderParameters()}
          <div className="idt-model-actions"><button type="submit" className="idt-calculate"><svg viewBox="0 0 12 14" aria-hidden="true"><path d="M2 1.5 10 7l-8 5.5Z"/></svg>Calculate</button><button type="button" className="idt-reset" onClick={clearModel}>Reset inputs</button><button type="button" className="idt-example" aria-label="Load an illustrative example" onClick={loadExample}>Example</button></div>
          {(modelState.error || modelCheck?.error) && <p className="idt-model-message" role="alert">{modelState.error || modelCheck.error}</p>}
          <p className="idt-sr-only" role="status">{modelCheck?.confirmation}</p>
          <div className="idt-model-result" data-live-model={model ? 'ready' : 'incomplete'}>
            <div className="idt-result-heading"><h4>Result</h4><span>{model ? primary.unit : 'Enter values or load an example'}</span></div>
            <div className="idt-result-pair"><div><span className="idt-result-symbol" aria-hidden="true">{primarySymbol} =</span><output className="idt-main-value" aria-label={primary.accessible} aria-live="polite" aria-atomic="true" data-model-value={model ? primary.value : ''}>{model ? mainFmt(primary.value) : '—'}</output></div><div><span className="idt-result-symbol" aria-hidden="true">{second.symbol} =</span><output className="idt-secondary-value" aria-label={second.accessible} aria-live="polite" data-delta-value={currentDesk === 'equity-derivatives' && model ? second.value : undefined} data-secondary-value={model ? second.value : ''}>{model ? mainFmt(second.value) : '—'}</output>{currentDesk === 'rates' && draft.rates.mode === 'pv' && model && <span className="idt-result-percent">%</span>}</div></div>
          </div>
        </form>
        {detailView && <div className="idt-greeks-summary"><h3>{detailName}</h3><p className="idt-note">Shared manual parameters above. Values update together.</p><dl className="idt-risk-strip">{currentDesk === 'equity-derivatives' ? Object.keys(METRICS).filter(metric => metric !== 'price').map(metric => <Metric key={metric} label={METRICS[metric][0]} value={model?.greeks[metric]} unit={metricUnit(metric, model?.currency || 'currency')}/>) : currentDesk === 'rates' ? <><Metric label="Present value" value={model?.presentValue} unit={model?.currency || 'currency'}/><Metric label="Annual effective yield" value={model?.yieldRate * 100} unit="%"/><Metric label="Redemption" value={model?.notional} unit={model?.currency || 'currency'}/></> : <><Metric label="P&L standard deviation" value={model?.standardDeviation} unit={model?.currency || 'currency'}/><Metric label="Signed contribution x" value={model?.x} unit={model?.currency || 'currency'}/><Metric label="Signed contribution y" value={model?.y} unit={model?.currency || 'currency'}/></>}</dl></div>}
        {detailView && model && <div className="idt-sensitivity-settings"><div className="idt-chart-choices"><ChoiceField label="Sensitivity axis" value={draft.sensitivity.axis} onChange={value => setRecord(previous => ({ scope, draft: { ...previous.draft, sensitivity: { ...previous.draft.sensitivity, axis: value, lower: '', upper: '' } } }))}>{Object.entries(AXES[currentDesk]).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>{currentDesk === 'equity-derivatives' && <ChoiceField label="Sensitivity metric" value={chartSettings.metric} onChange={value => update('sensitivity', 'metric', value)}>{Object.entries(METRICS).filter(([metric]) => metric !== 'price').map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>}</div>
          {plotState.value && !(currentDesk === 'rates' && draft.rates.mode === 'yield' && draft.sensitivity.axis === 'yield') && <div className="idt-scrub"><label htmlFor={id + '-scrub'}>Move {AXES[currentDesk][draft.sensitivity.axis][0].toLowerCase()} <output>{fmt(modelAxisValue(model, draft.sensitivity.axis))} {AXES[currentDesk][draft.sensitivity.axis][1]}</output></label><input id={id + '-scrub'} type="range" aria-label={'Working tools adjust ' + AXES[currentDesk][draft.sensitivity.axis][0].toLowerCase()} min={plotState.value.points[0].x} max={plotState.value.points.at(-1).x} step={(plotState.value.points.at(-1).x - plotState.value.points[0].x) / 200} value={Math.max(plotState.value.points[0].x, Math.min(plotState.value.points.at(-1).x, modelAxisValue(model, draft.sensitivity.axis)))} onChange={event => scrub(event.target.value)}/></div>}
        </div>}
        {plotState.value ? <SensitivityFigure compact={!detailView} evidence={detailView} plot={plotState.value} model={model} id={id + '-figure'}/> : !modelState.error && !plotState.error ? <SensitivityFigure compact={!detailView} evidence={false} illustrative plot={illustration.plot} model={illustration.model} id={id + '-illustration'}/> : <p className="idt-error" role="alert">{plotState.error || modelState.error}</p>}
        {detailView && model && <div className="idt-range-settings"><span>Displayed range</span><label>Start<input aria-label="Working tools Range start" type="number" step="any" value={draft.sensitivity.lower} placeholder={fmt(plotState.range[0])} onChange={event => update('sensitivity', 'lower', event.target.value)}/></label><label>End<input aria-label="Working tools Range end" type="number" step="any" value={draft.sensitivity.upper} placeholder={fmt(plotState.range[1])} onChange={event => update('sensitivity', 'upper', event.target.value)}/></label><button type="button" className="idt-text-button" onClick={() => setRecord(previous => ({ scope, draft: { ...previous.draft, sensitivity: { ...previous.draft.sensitivity, lower: '', upper: '' } } }))}>Centre range</button></div>}

        <p className="idt-storage-note">{saveFailed ? 'Draft inputs could not be saved in this browser.' : 'Independent inputs'}{currentDesk === 'equity-derivatives' ? ' · European · ACT/365F · continuous r / q.' : currentDesk === 'rates' ? ' · Annual effective yield.' : ' · Common horizon; no time scaling.'}<span className="idt-sr-only"> No answer autofill.</span></p>
      </>}

      {activeTab === 'formulas' && <div className="idt-formulas">{FORMULAS[currentDesk].map(([title, expression, note]) => <section key={title}><h3>{title}</h3><pre>{expression}</pre><p>{note}</p></section>)}</div>}
    </div>
    <section ref={calculatorRegion} id={id + '-calculator'} role="region" aria-label="Calculator" hidden={activeTab !== 'calculator'}>{activeTab === 'calculator' && <div className="idt-calculator-card"><button type="button" className="idt-back-tools" onClick={() => { selectTab('bench'); requestAnimationFrame(() => tabRefs.current[0]?.focus({ preventScroll: true })); }}>← Back to pricing tools</button><h3>Calculator</h3><p className="idt-note">Arithmetic, powers, roots, ln / exp and normal N / φ.</p><form onSubmit={event => { event.preventDefault(); try { setCalculatorResult({ scope, value: evaluateDeskCalculation(draft.calculator) }); setCalculatorError(''); } catch (error) { setCalculatorResult(null); setCalculatorError(error.message); } }}><div className="idt-field-grid">{field('calculator', 'a', 'a')}<ChoiceField label="Operation" value={draft.calculator.operation} onChange={value => update('calculator', 'operation', value)}>{Object.entries(OPERATIONS).map(([value, operation]) => <option key={value} value={value}>{operation.label}</option>)}</ChoiceField>{!OPERATIONS[draft.calculator.operation]?.unary && field('calculator', 'b', 'b')}</div><button type="submit" className="idt-calculate">Calculate</button><button type="button" className="idt-reset" onClick={clearCalculator}>Reset inputs</button>{calculatorResult?.scope === scope && <div className="idt-calculator-result"><span>{calculatorResult.value.expression}</span><output aria-label="Calculator result" aria-live="polite">{fmt(calculatorResult.value.value)}</output></div>}{calculatorError && <p className="idt-error" role="alert">{calculatorError}</p>}</form></div>}</section>
    <button type="button" className="idt-desk-footer idt-open-calculator" aria-label="Open calculator" aria-controls={id + '-calculator'} aria-expanded={activeTab === 'calculator'} onClick={openCalculator}>
      <span className="idt-desk-footer-mark" aria-hidden="true">{icon('calculator')}</span>
      <span className="idt-desk-footer-name">Calculator<span>Arithmetic, powers & probabilities</span></span>
      <span className="idt-desk-footer-arrow" aria-hidden="true">↗</span>
    </button>
  </section>;
}
