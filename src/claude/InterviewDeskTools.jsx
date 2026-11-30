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
    if (['bench', 'calculator', 'formulas'].includes(saved.draft?.tab)) empty.tab = saved.draft.tab;
    if (saved.draft?.tab === 'model' || saved.draft?.tab === 'sensitivity') empty.tab = 'bench';
    if (saved.draft?.origin === 'example') empty.origin = 'example';
    if (!Object.hasOwn(OPERATIONS, empty.calculator.operation)) empty.calculator.operation = 'add';
    if (!Object.hasOwn(AXES[desk], empty.sensitivity.axis)) empty.sensitivity.axis = Object.keys(AXES[desk])[0];
    if (!Object.hasOwn(METRICS, empty.sensitivity.metric)) empty.sensitivity.metric = 'price';
    if (!['pv', 'yield'].includes(empty.rates.mode)) empty.rates.mode = 'pv';
    if (!['years', 'days'].includes(empty.option.timeUnit)) empty.option.timeUnit = 'years';
  } catch { /* An unavailable or invalid draft never prevents use of the tools. */ }
  return empty;
}

function NumberField({ label, value, onChange, unit, min, max }) {
  return <label className="idt-field"><span>{label}</span><input aria-label={'Working tools ' + label} type="number" step="any" required value={value} onChange={event => onChange(event.target.value)} min={min} max={max}/>{unit && <small>{unit}</small>}</label>;
}
function ChoiceField({ label, value, onChange, children }) {
  return <label className="idt-field"><span>{label}</span><select aria-label={'Working tools ' + label} required value={value} onChange={event => onChange(event.target.value)}>{children}</select></label>;
}
function CurrencyField({ value, onChange }) {
  return <ChoiceField label="Quote currency" value={value} onChange={onChange}><option value="">Currency</option>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</ChoiceField>;
}
const Metric = ({ label, value, unit }) => <div><dt>{label}</dt><dd><strong>{fmt(value)}</strong><span>{unit}</span></dd></div>;

function SensitivityFigure({ plot, model, id, illustrative = false }) {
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
  const left = 72, right = width - 18, top = 30, bottom = illustrative ? width < 500 ? 210 : 252 : width < 500 ? 282 : 342;
  const height = bottom + 55;
  const tick = value => value !== 0 && (Math.abs(value) >= 1e5 || Math.abs(value) < .001) ? value.toExponential(1) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value);
  const mapX = x => left + (x - xMin) / (xMax - xMin) * (right - left);
  const mapY = y => bottom - (y - yMin) / (yMax - yMin) * (bottom - top);
  const line = points.map((point, index) => (index ? 'L' : 'M') + mapX(point.x).toFixed(2) + ',' + mapY(point.y).toFixed(2)).join(' ');
  const [axisLabel, axisUnit] = AXES[plot.desk][plot.axis];
  const metricLabel = plot.desk === 'rates' ? 'Present value' : plot.desk === 'market-risk' ? 'Value at Risk' : METRICS[plot.metric][0];
  const valueUnit = plot.desk === 'equity-derivatives' ? metricUnit(plot.metric, plot.currency) : plot.currency;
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
  return <figure className={'idt-figure' + (illustrative ? ' idt-preview-figure' : '')} data-illustrative={illustrative ? 'true' : undefined} ref={figureRef}>
    <figcaption id={id}><div><span className="idt-kicker">{illustrative ? 'Illustrative curve' : 'Live sensitivity'}</span><strong>{metricLabel} <em>across {axisLabel.toLowerCase()}.</em></strong></div><span>{valueUnit}</span></figcaption>
    {!illustrative && <div className="idt-inspection"><span>{inspected === null ? 'Your assumption' : 'Inspecting curve'}</span><output aria-live="polite">{axisLabel} {fmt(point.x)} {axisUnit} <b>→ {fmt(point.y)}</b></output></div>}
    <div className="idt-chart-focus" role={illustrative ? undefined : 'group'} tabIndex={illustrative ? undefined : 0} aria-label={illustrative ? undefined : 'Inspect the sensitivity curve'} aria-describedby={illustrative ? undefined : id + '-keys'} onKeyDown={illustrative ? undefined : inspectKey}>
      <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-labelledby={id} aria-describedby={id + '-description'} onPointerMove={illustrative ? undefined : pointerMove} onPointerLeave={illustrative ? undefined : () => setInspected(null)}>
        <desc id={id + '-description'}>{'41 recalculated model points, with all other manually entered inputs held fixed. Start ' + fmt(points[0].y) + ', end ' + fmt(points.at(-1).y) + '. Full numerical table below.'}</desc>
        <defs><linearGradient id={id + '-wash'} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="currentColor" stopOpacity=".13"/><stop offset="100%" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
        {[0, .25, .5, .75, 1].map(fraction => { const y = yMin + fraction * (yMax - yMin); return <g key={fraction}><line x1={left} x2={right} y1={mapY(y)} y2={mapY(y)} className="idt-grid-line"/><text x={left - 12} y={mapY(y) + 4} textAnchor="end">{tick(y)}</text></g>; })}
        <path d={line + 'L' + right + ',' + bottom + 'L' + left + ',' + bottom + 'Z'} fill={'url(#' + id + '-wash)'} className="idt-plot-wash"/>
        <path d={line} className="idt-plot-line"/>
        {!illustrative && pointVisible && <g><line className="idt-cursor-line" x1={mapX(point.x)} x2={mapX(point.x)} y1={top} y2={bottom}/><circle className="idt-current-halo" cx={mapX(point.x)} cy={mapY(point.y)} r="10"/><circle className="idt-current-point" cx={mapX(point.x)} cy={mapY(point.y)} r="4"/></g>}
        {[xMin, (xMin + xMax) / 2, xMax].map((x, index) => <text key={index} x={mapX(x)} y={bottom + 24} textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{tick(x)}</text>)}
        <text x={(left + right) / 2} y={height - 6} textAnchor="middle">{axisLabel} ({axisUnit})</text>
      </svg>
    </div>
    {illustrative ? <p className="idt-note">Independent illustrative inputs: {model.desk === 'equity-derivatives' ? 'European call · strike 100 · volatility 24% · 0.75 years · r 3% · q 1% · USD.' : model.desk === 'rates' ? 'Redemption EUR 1,000 · 3 years · annual effective yield 4.2%.' : 'USD exposures +1,500,000 / −1,000,000 · horizon volatility 1.2% / 2% · normal z 2.326347874.'} Enter your own inputs or load this example to activate the live model.</p> : <><p className="idt-note" id={id + '-keys'}>Move across the curve or focus it and use ← / →. Escape returns to your assumption. Model values, no market feed.</p>
    <div className="idt-data"><div className="idt-data-heading"><h4>Numerical evidence</h4><span>41 repriced points</span></div><div className="idt-table-scroll" tabIndex={0} role="region" aria-label="Sensitivity data"><table><caption>{metricLabel + ' by ' + axisLabel + ' · other inputs fixed'}</caption><thead><tr><th scope="col">{axisLabel} ({axisUnit})</th><th scope="col">{metricLabel}</th><th scope="col">Change vs your input</th></tr></thead><tbody>{points.map((row, index) => <tr key={index}><td>{fmt(row.x)}</td><td>{fmt(row.y)}</td><td>{fmt(row.y - baseY)}</td></tr>)}</tbody></table></div></div></>}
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
  const [saveFailed, setSaveFailed] = useState(false);
  const id = useId();
  const tabRefs = useRef([]);
  const draft = record.scope === scope ? record.draft : blankDraft(currentDesk);
  const activeTab = draft.tab;
  const tabs = [['bench', 'Model & sensitivity'], ['calculator', 'Calculator'], ['formulas', 'Formula library']];
  const section = deskSection(currentDesk);
  const deskName = currentDesk === 'rates' ? 'Rates' : currentDesk === 'market-risk' ? 'Market risk' : 'Equity derivatives';
  const modelState = useMemo(() => {
    if (!modelReadiness(currentDesk, draft)) return { value: null, error: '' };
    try { return { value: currentDesk === 'rates' ? calculateDeskRates(draft.rates) : currentDesk === 'market-risk' ? calculateDeskRisk(draft.risk) : calculateDeskOption(draft.option), error: '' }; }
    catch (error) { return { value: null, error: error.message }; }
  }, [currentDesk, draft.option, draft.rates, draft.risk]);
  const model = modelState.value;
  const illustration = useMemo(() => {
    const example = EXAMPLES[currentDesk];
    const sample = currentDesk === 'rates' ? calculateDeskRates(example) : currentDesk === 'market-risk' ? calculateDeskRisk(example) : calculateDeskOption(example);
    const axis = Object.keys(AXES[currentDesk])[0];
    const range = automaticRange(sample, axis);
    return { model: sample, plot: buildDeskSensitivity(sample, { axis, metric: 'price', lower: String(range[0]), upper: String(range[1]) }) };
  }, [currentDesk]);
  const plotState = useMemo(() => {
    if (!model) return { value: null, error: '', range: null };
    const range = automaticRange(model, draft.sensitivity.axis);
    try { return { value: buildDeskSensitivity(model, { ...draft.sensitivity, lower: draft.sensitivity.lower.trim() || String(range[0]), upper: draft.sensitivity.upper.trim() || String(range[1]) }), error: '', range }; }
    catch (error) { return { value: null, error: error.message, range }; }
  }, [model, draft.sensitivity]);
  const primary = currentDesk === 'rates' && draft.rates.mode === 'yield' ? { label: 'Annual effective yield', value: model?.yieldRate * 100, unit: '% · annual compounding', accessible: 'Live annual effective yield' } : currentDesk === 'rates' ? { label: 'Present value', value: model?.presentValue, unit: model?.currency || 'quote currency', accessible: 'Live present value' } : currentDesk === 'market-risk' ? { label: 'Value at Risk', value: model?.valueAtRisk, unit: model?.currency || 'quote currency', accessible: 'Live Value at Risk' } : { label: 'Option premium', value: model?.price, unit: (model?.currency || 'quote currency') + ' per option unit', accessible: 'Live option premium' };
  useEffect(() => {
    if (record.scope === scope) return;
    setRecord({ scope, draft: restoreDraft(key, currentDesk) }); setCalculatorResult(null); setCalculatorError('');
  }, [scope, record.scope, key, currentDesk]);
  useEffect(() => {
    if (!key || record.scope !== scope) return;
    try { localStorage.setItem(key, JSON.stringify({ version: 2, desk: currentDesk, draft: record.draft })); setSaveFailed(false); }
    catch { setSaveFailed(true); }
  }, [key, scope, currentDesk, record]);
  const update = (group, name, value) => {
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
    setRecord({ scope, draft: data });
  };
  const clear = () => { setRecord({ scope, draft: blankDraft(currentDesk) }); setCalculatorResult(null); setCalculatorError(''); };
  const field = (group, name, label, unit, min, max) => <NumberField key={name} label={label} unit={unit} value={draft[group][name]} min={min} max={max} onChange={value => update(group, name, value)}/>;
  const scrub = value => {
    const formatted = Number(value).toPrecision(10);
    const axis = draft.sensitivity.axis;
    const target = currentDesk === 'market-risk' ? 'correlation' : currentDesk === 'rates' ? axis === 'yield' ? 'yield' : 'maturity' : axis === 'spot' ? 'spot' : axis === 'volatility' ? 'volatility' : axis === 'riskFreeRate' ? 'rate' : 'maturity';
    const nextValue = currentDesk === 'equity-derivatives' && axis === 'maturityYears' && draft.option.timeUnit === 'days' ? String(Number(formatted) * 365) : formatted;
    setRecord(previous => ({ scope, draft: { ...previous.draft, origin: 'manual', [section]: { ...previous.draft[section], [target]: nextValue }, sensitivity: { ...previous.draft.sensitivity, lower: previous.draft.sensitivity.lower || String(plotState.value.points[0].x), upper: previous.draft.sensitivity.upper || String(plotState.value.points.at(-1).x) } } }));
  };
  return <section className="idt-workspace idt-live-bench" aria-label="Working tools" data-interview-desk-tools>
    <header className="idt-heading"><div><span className="idt-kicker">{deskName} / {currentDesk === 'equity-derivatives' ? 'Black–Scholes bench' : currentDesk === 'rates' ? 'Zero-coupon bench' : 'Delta-normal bench'}</span><h2>Change the assumption.<br/><em>Read the consequence.</em></h2></div><div className="idt-head-actions"><button type="button" className="idt-demo" onClick={loadExample}>Load an illustrative example <span aria-hidden="true">↗</span></button><button type="button" className="idt-clear" onClick={clear}>Clear tools</button></div></header>
    <p className="idt-introduction">Your own hypotheses, live through the model. The case ticket and your answer stay separate.</p>
    <div className="idt-tabs" role="tablist" aria-label="Working tool">{tabs.map(([tab, label], index) => <button type="button" key={tab} ref={element => { tabRefs.current[index] = element; }} role="tab" id={id + '-tab-' + tab} aria-selected={activeTab === tab} aria-controls={id + '-panel'} tabIndex={activeTab === tab ? 0 : -1} onKeyDown={event => tabKey(event, index)} onClick={() => selectTab(tab)}>{label}</button>)}</div>
    <div className="idt-tabpanel" role="tabpanel" id={id + '-panel'} aria-labelledby={id + '-tab-' + activeTab} tabIndex={0}>
      {activeTab === 'bench' && <><a className="idt-input-jump" href={'#' + id + '-inputs'}>Enter / edit inputs <span aria-hidden="true">↓</span></a><div className="idt-bench-grid">
        <div className="idt-consequences"><div className="idt-model-result" data-live-model={model ? 'ready' : 'incomplete'}><div className="idt-result-caption"><span>{primary.label}</span><span className="idt-live-label">{model ? 'Live model' : 'Awaiting inputs'}</span></div><output className="idt-main-value" aria-label={primary.accessible} aria-live="polite" aria-atomic="true" data-model-value={model ? primary.value : ''}>{model ? mainFmt(primary.value) : '—'}</output><span className="idt-main-unit">{primary.unit}</span>
          {model && <dl className="idt-risk-strip">{currentDesk === 'equity-derivatives' ? Object.entries(model.greeks).map(([metric, value]) => <Metric key={metric} label={METRICS[metric][0]} value={value} unit={metricUnit(metric, model.currency)}/>) : currentDesk === 'rates' ? <><Metric label={draft.rates.mode === 'yield' ? 'Present value' : 'Annual effective yield'} value={draft.rates.mode === 'yield' ? model.presentValue : model.yieldRate * 100} unit={draft.rates.mode === 'yield' ? model.currency : '%'}/><Metric label="Redemption" value={model.notional} unit={model.currency}/><Metric label="Maturity" value={model.maturity} unit="years"/></> : <><Metric label="P&L standard deviation" value={model.standardDeviation} unit={model.currency}/><Metric label="Signed contribution x" value={model.x} unit={model.currency}/><Metric label="Signed contribution y" value={model.y} unit={model.currency}/></>}</dl>}
          {modelState.error && <p className="idt-error" role="alert">{modelState.error}</p>}
          {model?.limit && model.limit !== 'closed_form' && <p className="idt-note">{model.limit === 'expiry' ? 'Expiry limit: intrinsic value, half delta at the strike, other Greeks reported as zero.' : 'Zero-volatility limit: symmetric half delta at the discounted forward strike. The kink is not classically differentiable.'}</p>}
        </div>
        {model && <div className="idt-sensitivity-settings"><div className="idt-chart-choices"><ChoiceField label="Sensitivity axis" value={draft.sensitivity.axis} onChange={value => setRecord(previous => ({ scope, draft: { ...previous.draft, sensitivity: { ...previous.draft.sensitivity, axis: value, lower: '', upper: '' } } }))}>{Object.entries(AXES[currentDesk]).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>{currentDesk === 'equity-derivatives' && <ChoiceField label="Sensitivity metric" value={draft.sensitivity.metric} onChange={value => update('sensitivity', 'metric', value)}>{Object.entries(METRICS).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>}</div>
          {plotState.value && !(currentDesk === 'rates' && draft.rates.mode === 'yield' && draft.sensitivity.axis === 'yield') && <div className="idt-scrub"><label htmlFor={id + '-scrub'}>Move {AXES[currentDesk][draft.sensitivity.axis][0].toLowerCase()} <output>{fmt(modelAxisValue(model, draft.sensitivity.axis))} {AXES[currentDesk][draft.sensitivity.axis][1]}</output></label><input id={id + '-scrub'} type="range" aria-label={'Working tools adjust ' + AXES[currentDesk][draft.sensitivity.axis][0].toLowerCase()} min={plotState.value.points[0].x} max={plotState.value.points.at(-1).x} step={(plotState.value.points.at(-1).x - plotState.value.points[0].x) / 200} value={Math.max(plotState.value.points[0].x, Math.min(plotState.value.points.at(-1).x, modelAxisValue(model, draft.sensitivity.axis)))} onChange={event => scrub(event.target.value)}/></div>}
        </div>}
        {plotState.value ? <SensitivityFigure plot={plotState.value} model={model} id={id + '-figure'}/> : !modelState.error && !plotState.error ? <SensitivityFigure illustrative plot={illustration.plot} model={illustration.model} id={id + '-illustration'}/> : <div className="idt-empty-plane"><h3>Adjust the {plotState.error ? 'displayed range' : 'model inputs'}.</h3><p>{plotState.error || modelState.error}</p></div>}
        {model && <div className="idt-range-settings"><span>Displayed range <small>Blank limits follow your inputs.</small></span><label>Start<input aria-label="Working tools Range start" type="number" step="any" value={draft.sensitivity.lower} placeholder={fmt(plotState.range[0])} onChange={event => update('sensitivity', 'lower', event.target.value)}/></label><label>End<input aria-label="Working tools Range end" type="number" step="any" value={draft.sensitivity.upper} placeholder={fmt(plotState.range[1])} onChange={event => update('sensitivity', 'upper', event.target.value)}/></label><button type="button" className="idt-text-button" onClick={() => setRecord(previous => ({ scope, draft: { ...previous.draft, sensitivity: { ...previous.draft.sensitivity, lower: '', upper: '' } } }))}>Centre range</button></div>}
        </div>
        <div className="idt-assumptions" id={id + '-inputs'} tabIndex={-1}><div className="idt-section-heading"><h3>Assumptions</h3><span>{draft.origin === 'example' ? 'Illustrative example' : 'Your inputs'}</span></div>
          <div className="idt-field-grid">
            {currentDesk === 'equity-derivatives' && <>
              <ChoiceField label="European option" value={draft.option.optionType} onChange={value => update('option', 'optionType', value)}><option value="">Call or put</option><option value="call">Call</option><option value="put">Put</option></ChoiceField>
              <CurrencyField value={draft.option.currency} onChange={value => update('option', 'currency', value)}/>
              {field('option', 'spot', 'Spot', 'quote currency per underlying unit', 1e-8)}
              {field('option', 'strike', 'Strike', 'quote currency per underlying unit', 1e-8)}
              {field('option', 'volatility', 'Annual volatility', '%', 0, 500)}
              {field('option', 'maturity', 'Time to expiry', draft.option.timeUnit === 'days' ? 'calendar days · ACT/365F' : 'years · ACT/365F', 0)}
              <ChoiceField label="Expiry input unit" value={draft.option.timeUnit} onChange={value => update('option', 'timeUnit', value)}><option value="years">Years</option><option value="days">Calendar days / 365</option></ChoiceField>
              {field('option', 'rate', 'Risk-free rate', '% · continuously compounded', -100, 100)}
              {field('option', 'dividend', 'Dividend yield', '% · continuous yield', -100, 100)}
            </>}
            {currentDesk === 'rates' && <>
              <ChoiceField label="Solve for" value={draft.rates.mode} onChange={value => update('rates', 'mode', value)}><option value="pv">Present value</option><option value="yield">Annual effective yield</option></ChoiceField>
              <CurrencyField value={draft.rates.currency} onChange={value => update('rates', 'currency', value)}/>
              {field('rates', 'notional', 'Redemption amount', 'quote currency', 0)}
              {field('rates', 'maturity', 'Time to maturity', 'years', 0)}
              {draft.rates.mode === 'yield' ? field('rates', 'price', 'Present value', 'quote currency', 0) : field('rates', 'yield', 'Annual effective yield', '% · annual compounding')}
            </>}
            {currentDesk === 'market-risk' && <>
              <CurrencyField value={draft.risk.currency} onChange={value => update('risk', 'currency', value)}/>
              {field('risk', 'exposure1', 'Signed exposure 1', 'quote currency')}
              {field('risk', 'volatility1', 'Horizon volatility 1', '% · same horizon for both assets', 0)}
              {field('risk', 'exposure2', 'Signed exposure 2', 'quote currency')}
              {field('risk', 'volatility2', 'Horizon volatility 2', '% · same horizon for both assets', 0)}
              {field('risk', 'correlation', 'Correlation', '−1 to +1', -1, 1)}
              {field('risk', 'z', 'Normal quantile z', 'positive · N(z) = confidence level', 0)}
            </>}
          </div>
          <p className="idt-note">{currentDesk === 'equity-derivatives' ? 'European exercise. Continuous r and q. Annual volatility. ACT/365F. Outputs are per option unit, before position sign, quantity and multiplier.' : currentDesk === 'rates' ? 'A single redemption. Annual effective compounding, with no coupons or inferred dates.' : 'Signed currency exposures. Same-horizon volatility. Zero-mean, linear, jointly normal P&L. No implicit time scaling.'}</p>
        </div>
      </div></>}
      {activeTab === 'calculator' && <div className="idt-calculator-layout"><div><span className="idt-kicker">Arithmetic / normal functions</span><h3>A clean line of <em>reasoning.</em></h3><p className="idt-note">Powers, roots, natural logs and exponentials. N is the normal CDF; φ is its density. Real, finite results only.</p></div><form onSubmit={event => { event.preventDefault(); try { setCalculatorResult({ scope, value: evaluateDeskCalculation(draft.calculator) }); setCalculatorError(''); } catch (error) { setCalculatorResult(null); setCalculatorError(error.message); } }}><div className="idt-field-grid">{field('calculator', 'a', 'a')}<ChoiceField label="Operation" value={draft.calculator.operation} onChange={value => update('calculator', 'operation', value)}>{Object.entries(OPERATIONS).map(([value, operation]) => <option key={value} value={value}>{operation.label}</option>)}</ChoiceField>{!OPERATIONS[draft.calculator.operation]?.unary && field('calculator', 'b', 'b')}</div><button type="submit" className="idt-run">Calculate</button>{calculatorResult?.scope === scope && <div className="idt-calculator-result"><span>{calculatorResult.value.expression}</span><output aria-label="Calculator result" aria-live="polite">{fmt(calculatorResult.value.value)}</output></div>}{calculatorError && <p className="idt-error" role="alert">{calculatorError}</p>}</form></div>}
      {activeTab === 'formulas' && <div className="idt-formulas">{FORMULAS[currentDesk].map(([title, expression, note]) => <section key={title}><h3>{title}</h3><pre>{expression}</pre><p>{note}</p></section>)}</div>}
    </div>
    <p className="idt-storage-note">{key ? saveFailed ? 'Draft inputs could not be saved in this browser. The bench still works.' : 'Your manual inputs stay in this browser; live results are recalculated. Clear tools resets this bench only.' : 'Your inputs stay in this open session. Clear tools resets this bench only.'}</p>
  </section>;
}
