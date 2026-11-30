import React, { useEffect, useId, useRef, useState } from 'react';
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
  tab: 'calculator',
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
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved?.version !== 1 || saved.desk !== desk) return empty;
    // Read only expected string fields. Never restore computed values or executable text.
    for (const section of ['calculator', 'option', 'rates', 'risk', 'sensitivity']) {
      for (const field of Object.keys(empty[section])) {
        if (typeof saved.draft?.[section]?.[field] === 'string') empty[section][field] = saved.draft[section][field].slice(0, 80);
      }
    }
    if (['calculator', 'model', 'sensitivity', 'formulas'].includes(saved.draft?.tab)) empty.tab = saved.draft.tab;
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
  return <ChoiceField label="Quote currency" value={value} onChange={onChange}><option value="">Choose currency</option>{CURRENCIES.map(currency => <option key={currency}>{currency}</option>)}</ChoiceField>;
}
const Metric = ({ label, value, unit }) => <div><dt>{label}</dt><dd><strong>{fmt(value)}</strong><span>{unit}</span></dd></div>;

function SensitivityFigure({ plot, id }) {
  const figureRef = useRef(null);
  const [width, setWidth] = useState(640);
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
  const margin = Math.max((max - min) * .12, Math.max(Math.abs(min), Math.abs(max)) * .02, 1e-10);
  const yMin = min - margin, yMax = max + margin;
  const left = 78, right = width - 14, top = 22, bottom = 236;
  const tick = value => value !== 0 && (Math.abs(value) >= 1e5 || Math.abs(value) < .001) ? value.toExponential(1) : new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 }).format(value);
  const mapX = x => left + (x - xMin) / (xMax - xMin) * (right - left);
  const mapY = y => bottom - (y - yMin) / (yMax - yMin) * (bottom - top);
  const line = points.map((point, index) => (index ? 'L' : 'M') + mapX(point.x).toFixed(2) + ',' + mapY(point.y).toFixed(2)).join(' ');
  const [axisLabel, axisUnit] = AXES[plot.desk][plot.axis];
  const metricLabel = plot.desk === 'rates' ? 'Present value' : plot.desk === 'market-risk' ? 'Value at Risk' : METRICS[plot.metric][0];
  const valueUnit = plot.desk === 'equity-derivatives' ? metricUnit(plot.metric, plot.currency) : plot.currency;
  return <figure className="idt-figure" ref={figureRef}>
    <figcaption id={id}><strong>{metricLabel}</strong><span>{axisLabel} in {axisUnit}. Other manually entered inputs held fixed.</span></figcaption>
    <svg viewBox={'0 0 ' + width + ' 285'} role="img" aria-labelledby={id} aria-describedby={id + '-description'}><desc id={id + '-description'}>{'41 recalculated points. Start: ' + fmt(points[0].y) + '. End: ' + fmt(points.at(-1).y) + '. Complete numerical values follow in the table.'}</desc>
      {[0, .5, 1].map(fraction => { const y = yMin + fraction * (yMax - yMin); return <g key={fraction}><line x1={left} x2={right} y1={mapY(y)} y2={mapY(y)} className="idt-grid-line"/><text x={left - 10} y={mapY(y) + 4} textAnchor="end">{tick(y)}</text></g>; })}
      <path d={line} className="idt-plot-line"/>
      {[xMin, (xMin + xMax) / 2, xMax].map((x, index) => <text key={index} x={mapX(x)} y={bottom + 24} textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{tick(x)}</text>)}
      <text x={(left + right) / 2} y="278" textAnchor="middle">{axisLabel} ({axisUnit})</text>
    </svg>
    <p className="idt-note">{metricLabel}: {valueUnit}. A sampled model sensitivity, with no market feed.</p>
    <details className="idt-data"><summary>Read all 41 calculated points</summary><div className="idt-table-scroll" tabIndex={0} role="region" aria-label="Sensitivity data"><table><caption>{metricLabel + ' by ' + axisLabel}</caption><thead><tr><th scope="col">{axisLabel} ({axisUnit})</th><th scope="col">{metricLabel}</th></tr></thead><tbody>{points.map((point, index) => <tr key={index}><td>{fmt(point.x)}</td><td>{fmt(point.y)}</td></tr>)}</tbody></table></div></details>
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

/**
 * No task, ticket, answer or callback is accepted.
 * Optional storageKey is namespaced internally; persist manual strings only.
 * Mount outside the attempt form because these controls have their own forms.
 */
export default function InterviewDeskTools({ storageKey, desk = 'equity-derivatives' }) {
  const currentDesk = DESKS.includes(desk) ? desk : 'equity-derivatives';
  const key = typeof storageKey === 'string' && storageKey ? 'tpl.interview.desk-tools.v1:' + storageKey : null;
  const scope = currentDesk + ':' + (key || 'session');
  const [record, setRecord] = useState(() => ({ scope, draft: restoreDraft(key, currentDesk) }));
  const [calculatorResult, setCalculatorResult] = useState(null);
  const [modelResult, setModelResult] = useState(null);
  const [plot, setPlot] = useState(null);
  const [error, setError] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const id = useId();
  const tabRefs = useRef([]);
  const draft = record.scope === scope ? record.draft : blankDraft(currentDesk);
  const activeTab = draft.tab;
  const visibleModel = modelResult?.scope === scope ? modelResult.value : null;
  const visiblePlot = plot?.scope === scope ? plot.value : null;
  const visibleCalculator = calculatorResult?.scope === scope ? calculatorResult.value : null;
  const modelName = currentDesk === 'rates' ? 'PV & yield' : currentDesk === 'market-risk' ? 'Risk aggregation' : 'Manual pricer';
  const tabs = [['calculator', 'Calculator'], ['model', modelName], ['sensitivity', 'Sensitivity'], ['formulas', 'Formula library']];
  useEffect(() => {
    if (record.scope === scope) return;
    setRecord({ scope, draft: restoreDraft(key, currentDesk) });
    setCalculatorResult(null); setModelResult(null); setPlot(null); setError('');
  }, [scope, record.scope, key, currentDesk]);
  useEffect(() => {
    if (!key || record.scope !== scope) return;
    try { localStorage.setItem(key, JSON.stringify({ version: 1, desk: currentDesk, draft: record.draft })); setSaveFailed(false); }
    catch { setSaveFailed(true); }
  }, [key, scope, currentDesk, record]);
  const update = (section, field, value) => {
    setRecord(previous => {
      const data = previous.scope === scope ? previous.draft : blankDraft(currentDesk);
      return { scope, draft: { ...data, [section]: { ...data[section], [field]: value } } };
    });
    setError('');
    if (section === 'calculator') setCalculatorResult(null);
    else if (section === 'sensitivity') setPlot(null);
    else { setModelResult(null); setPlot(null); }
  };
  const selectTab = tab => { setRecord(previous => ({ scope, draft: { ...(previous.scope === scope ? previous.draft : blankDraft(currentDesk)), tab } })); setError(''); };
  const onTabKey = (event, index) => {
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault(); selectTab(tabs[next][0]); tabRefs.current[next]?.focus();
  };
  const run = (event, action) => { event.preventDefault(); setError(''); try { action(); } catch (cause) { setError(cause.message || 'Check the entered values.'); } };
  const clear = () => { setRecord({ scope, draft: blankDraft(currentDesk) }); setCalculatorResult(null); setModelResult(null); setPlot(null); setError(''); };
  const field = (section, name, label, unit, min, max) => <NumberField key={name} label={label} unit={unit} value={draft[section][name]} min={min} max={max} onChange={value => update(section, name, value)}/>;
  return <section className="idt-workspace" aria-label="Working tools" data-interview-desk-tools>
    <header className="idt-heading"><div><span className="idt-kicker">Working tools</span><h2>A place to <em>work it out.</em></h2></div><button type="button" className="idt-clear" onClick={clear}>Clear tools</button></header>
    <p className="idt-introduction">Enter your own inputs. These tools do not read the ticket or fill your answer. If you use a model, explain that choice in your reasoning.</p>
    <div className="idt-tabs" role="tablist" aria-label="Working tool">
      {tabs.map(([tab, label], index) => <button type="button" key={tab} ref={element => { tabRefs.current[index] = element; }} role="tab" id={id + '-tab-' + tab} aria-selected={activeTab === tab} aria-controls={id + '-panel'} tabIndex={activeTab === tab ? 0 : -1} onKeyDown={event => onTabKey(event, index)} onClick={() => selectTab(tab)}>{label}</button>)}
    </div>
    <div className="idt-tabpanel" role="tabpanel" id={id + '-panel'} aria-labelledby={id + '-tab-' + activeTab} tabIndex={0}>
      {activeTab === 'calculator' && <>
        <form onSubmit={event => run(event, () => setCalculatorResult({ scope, value: evaluateDeskCalculation(draft.calculator) }))}>
          <div className="idt-field-grid">
            <ChoiceField label="Operation" value={draft.calculator.operation} onChange={value => update('calculator', 'operation', value)}>{Object.entries(OPERATIONS).map(([value, operation]) => <option key={value} value={value}>{operation.label}</option>)}</ChoiceField>
            {field('calculator', 'a', 'a')}
            {!OPERATIONS[draft.calculator.operation]?.unary && field('calculator', 'b', 'b')}
          </div><button type="submit" className="idt-run">Calculate</button>
        </form>
        {visibleCalculator && <div className="idt-calculator-result" role="status"><span>{visibleCalculator.expression}</span><output aria-label="Calculator result">{fmt(visibleCalculator.value)}</output></div>}
        <p className="idt-note">Natural logarithms and exponentials. N is the standard normal cumulative probability; φ is its density. Only real, finite results are displayed.</p>
      </>}
      {activeTab === 'model' && <>
        <form onSubmit={event => run(event, () => { const value = currentDesk === 'rates' ? calculateDeskRates(draft.rates) : currentDesk === 'market-risk' ? calculateDeskRisk(draft.risk) : calculateDeskOption(draft.option); setModelResult({ scope, value }); setPlot(null); })}>
          <div className="idt-field-grid">
            {currentDesk === 'equity-derivatives' && <>
              <ChoiceField label="European option" value={draft.option.optionType} onChange={value => update('option', 'optionType', value)}><option value="">Choose call or put</option><option value="call">Call</option><option value="put">Put</option></ChoiceField>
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
          <button type="submit" className="idt-run">{currentDesk === 'equity-derivatives' ? 'Run manual pricer' : currentDesk === 'rates' ? 'Calculate PV / yield' : 'Aggregate risk'}</button>
        </form>
        {visibleModel && <div className="idt-model-result" role="status" aria-label="Manual model result">
          <dl>{currentDesk === 'equity-derivatives' ? <><Metric label="Premium" value={visibleModel.price} unit={visibleModel.currency + ' per option unit'}/>{Object.entries(visibleModel.greeks).map(([metric, value]) => <Metric key={metric} label={METRICS[metric][0]} value={value} unit={metricUnit(metric, visibleModel.currency)}/>)}</> : currentDesk === 'rates' ? <><Metric label="Present value" value={visibleModel.presentValue} unit={visibleModel.currency}/><Metric label="Annual effective yield" value={visibleModel.yieldRate * 100} unit="%"/></> : <><Metric label="Value at Risk" value={visibleModel.valueAtRisk} unit={visibleModel.currency}/><Metric label="P&L standard deviation" value={visibleModel.standardDeviation} unit={visibleModel.currency}/><Metric label="Signed contribution x" value={visibleModel.x} unit={visibleModel.currency}/><Metric label="Signed contribution y" value={visibleModel.y} unit={visibleModel.currency}/></>}</dl>
          {currentDesk === 'equity-derivatives' && <p className="idt-note">{visibleModel.limit === 'expiry' ? 'Expiry convention: intrinsic value, half delta at the strike, and other displayed Greeks set to zero.' : visibleModel.limit === 'zero_volatility' ? 'Zero-volatility limit. At the discounted forward strike, the engine uses a symmetric half-delta convention; that payoff is not classically differentiable.' : 'European Black–Scholes–Merton with continuous rates and dividend yield, flat annual volatility and ACT/365F.'}</p>}
        </div>}
        <p className="idt-note">{currentDesk === 'equity-derivatives' ? 'All outputs are per option unit, before position sign, number of contracts and multiplier. Vega/Rho: +1 percentage point. Theta: one calendar day elapsed. No market feed.' : currentDesk === 'rates' ? 'Single redemption at maturity. Annual effective compounding, not a continuous rate. No coupons, credit spread or calendar inference.' : 'Zero-mean delta-normal model. Signed currency exposures, volatilities over one common horizon, and a positive one-sided normal quantile. No time scaling, nonlinear risk or liquidity adjustment.'}</p>
      </>}
      {activeTab === 'sensitivity' && <>
        <p className="idt-note">{visibleModel ? 'Uses your last manual model run. Changing any model input clears this result.' : 'First enter your own inputs and run ' + modelName + '. No values are taken from the case.'}</p>
        {!visibleModel && <button type="button" className="idt-text-button" onClick={() => selectTab('model')}>Enter model inputs →</button>}
        <form onSubmit={event => run(event, () => setPlot({ scope, value: buildDeskSensitivity(visibleModel, draft.sensitivity) }))}>
          <div className="idt-field-grid">
            <ChoiceField label="Sensitivity axis" value={draft.sensitivity.axis} onChange={value => update('sensitivity', 'axis', value)}>{Object.entries(AXES[currentDesk]).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>
            {currentDesk === 'equity-derivatives' && <ChoiceField label="Sensitivity metric" value={draft.sensitivity.metric} onChange={value => update('sensitivity', 'metric', value)}>{Object.entries(METRICS).map(([value, [label]]) => <option key={value} value={value}>{label}</option>)}</ChoiceField>}
            {field('sensitivity', 'lower', 'Range start', AXES[currentDesk][draft.sensitivity.axis][1])}
            {field('sensitivity', 'upper', 'Range end', AXES[currentDesk][draft.sensitivity.axis][1])}
          </div><button type="submit" className="idt-run" disabled={!visibleModel}>Plot sensitivity</button>
        </form>
        {visiblePlot && <SensitivityFigure plot={visiblePlot} id={id + '-figure'}/>}
      </>}
      {activeTab === 'formulas' && <div className="idt-formulas">{FORMULAS[currentDesk].map(([title, expression, note]) => <section key={title}><h3>{title}</h3><pre>{expression}</pre><p>{note}</p></section>)}</div>}
      {error && <p className="idt-error" role="alert">{error}</p>}
    </div>
    <p className="idt-storage-note">{key ? saveFailed ? 'You can keep working. Draft inputs could not be saved in this browser.' : 'Manual inputs stay in this browser. Calculated results are not saved. Clear tools resets this workspace only.' : 'Tools keep your inputs for this open session. Clear tools resets this workspace only.'}</p>
  </section>;
}
