import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { blackScholesOption, normalizeBlackScholesInput, solveImpliedVolatility } from '@/lib/blackScholes.mjs';
import { AssumptionPopover, NumericAssumption } from './AssumptionPopover';
import './FocusBlackScholes.css';

type Metric = 'price' | 'delta' | 'gamma' | 'vega' | 'theta' | 'rho';
type NumericField = 'spot' | 'strike' | 'volatility' | 'maturityDays' | 'marketPrice';
type EditField = NumericField | 'optionType';
type OptionType = 'call' | 'put';

const metrics: Record<Metric, { label: string; unit: string; explanation: string }> = {
  price: { label: 'Option price', unit: 'per option unit', explanation: 'Move spot to see how the value changes along the curve. Change volatility to reprice the entire relationship.' },
  delta: { label: 'Delta', unit: 'per spot unit', explanation: 'Delta is the local slope of the price curve. Move spot through the strike to see how the option’s exposure changes.' },
  gamma: { label: 'Gamma', unit: 'delta per spot unit', explanation: 'Gamma measures how quickly delta changes. Shorten time to expiry to see where convexity concentrates.' },
  vega: { label: 'Vega', unit: 'per +1 vol point', explanation: 'Vega is the local price change per volatility percentage point. Move spot away from the strike to compare sensitivity.' },
  theta: { label: 'Theta', unit: 'per calendar day', explanation: 'Theta is the local value change for a day elapsed. Compare maturities and see how time affects the current contract.' },
  rho: { label: 'Rho', unit: 'per +1 rate point', explanation: 'Rho measures the local value change per percentage point of the continuously compounded rate.' },
};

const metricNames = Object.keys(metrics) as Metric[];
const number = (value: number, digits = 4) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
const money = (value: number, currency: string, digits = 2, requiredDigits = 0) =>
  value !== 0 && Math.abs(value) < 10 ** -digits
    ? currency + ' ' + value.toExponential(2)
    : new Intl.NumberFormat('en-US', {
      style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: digits, minimumFractionDigits: requiredDigits,
    }).format(value);

export function readExplorerSnapshot(input: any) {
  const normalized = normalizeBlackScholesInput(input);
  const volatility = normalized.quoteMode === 'market_price' ? solveImpliedVolatility(normalized).volatility : normalized.volatility;
  const parameters = { ...normalized, volatility };
  return { parameters, option: blackScholesOption(parameters) };
}

export type BlackScholesSnapshot = ReturnType<typeof readExplorerSnapshot>;
const sameUnits = (live: BlackScholesSnapshot, reference: BlackScholesSnapshot | null): reference is BlackScholesSnapshot =>
  reference?.parameters.currency === live.parameters.currency;
const measured = (option: BlackScholesSnapshot['option'], metric: Metric): number =>
  metric === 'price' ? option.price : option.greeks[metric];

type CurveProps = {
  live: BlackScholesSnapshot;
  reference: BlackScholesSnapshot | null;
  metric: Metric;
  onSelectSpot: (spot: number) => void;
};

export function BlackScholesCurve({ live, reference, metric, onSelectSpot }: CurveProps) {
  const chartRef = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState({ width: 900, height: 325 });
  const [hoverSpot, setHoverSpot] = useState<number | null>(null);
  const id = useId();
  useEffect(() => {
    if (!chartRef.current) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (width > 0 && height > 0) setDimensions({ width, height });
    });
    observer.observe(chartRef.current);
    return () => observer.disconnect();
  }, []);
  const current = live.parameters;
  const comparison = sameUnits(live, reference) ? reference : null;
  const chart = useMemo(() => {
    const low = Math.max(1e-8, Math.min(current.strike * .5, current.spot, comparison?.parameters.spot ?? current.spot));
    const high = Math.min(1e12, Math.max(current.strike * 1.5, current.spot, comparison?.parameters.spot ?? current.spot));
    const points = Array.from({ length: 61 }, (_, index) => {
      const spot = low + (high - low) * index / 60;
      return {
        spot,
        value: measured(blackScholesOption({ ...current, spot }), metric),
        reference: comparison ? measured(blackScholesOption({ ...comparison.parameters, spot }), metric) : null,
      };
    });
    const values = points.flatMap(point => point.reference === null ? [point.value] : [point.value, point.reference]);
    values.push(measured(live.option, metric));
    if (comparison) values.push(measured(comparison.option, metric));
    const min = Math.min(...values);
    const max = Math.max(...values);
    const step = Math.max((max - min) / 3, Math.abs(max) * .03, 1e-8);
    const scale = 10 ** Math.floor(Math.log10(step));
    const tick = [1, 2, 2.5, 5, 10].find(multiplier => multiplier * scale >= step)! * scale;
    return { points, low, high, min: Math.floor(min / tick) * tick, max: Math.max(Math.ceil(max / tick) * tick, tick), tick };
  }, [live, current, comparison, metric]);
  const { width, height } = dimensions;
  const left = width < 400 ? 48 : 54, right = width - 18, top = 18, bottom = height - 31;
  const x = (spot: number) => left + (spot - chart.low) / (chart.high - chart.low) * (right - left);
  const y = (value: number) => bottom - (value - chart.min) / (chart.max - chart.min) * (bottom - top);
  const line = (key: 'value' | 'reference') => chart.points.map((point, index) =>
    (index === 0 ? 'M' : 'L') + x(point.spot).toFixed(2) + ',' + y(point[key]!).toFixed(2)).join(' ');
  const price = measured(live.option, metric);
  const readableNumber = (value: number) => value !== 0 && Math.abs(value) < .001 ? value.toExponential(2) : number(value, metric === 'price' ? 2 : 4);
  const spotAt = (event: { clientX: number; currentTarget: SVGSVGElement }) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const relative = ((event.clientX - bounds.left) * width / bounds.width - left) / (right - left);
    return relative < 0 || relative > 1 ? null : chart.low + relative * (chart.high - chart.low);
  };
  const select = (spot: number) => { setHoverSpot(null); onSelectSpot(Number(spot.toPrecision(10))); };
  const adjust = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') { setHoverSpot(null); return; }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const step = (chart.high - chart.low) / 100;
    const next = event.key === 'Home' ? chart.low : event.key === 'End' ? chart.high
      : current.spot + (event.key === 'ArrowRight' ? step : -step);
    select(Math.min(chart.high, Math.max(chart.low, next)));
  };
  const yTicks = Array.from({ length: 7 }, (_, index) => chart.min + index * chart.tick).filter(value => value <= chart.max + chart.tick * .01);
  const xTicks = Array.from({ length: width < 440 ? 3 : 5 }, (_, index) => index);
  const cursorX = x(current.spot);
  const cursorY = y(price);
  const hoveredValue = hoverSpot === null ? null : measured(blackScholesOption({ ...current, spot: hoverSpot }), metric);
  return <>
    <div ref={chartRef} className="focus-bs__chart" role="slider" tabIndex={0} aria-label="Select spot on the Black–Scholes curve"
      aria-valuemin={chart.low} aria-valuemax={chart.high} aria-valuenow={current.spot}
      aria-valuetext={number(current.spot, 6) + ' ' + current.currency + ', ' + metrics[metric].label + ' ' + readableNumber(price)}
      aria-describedby={id + '-caption'} data-curve-spot={current.spot} onKeyDown={adjust}>
      <svg viewBox={'0 0 ' + width + ' ' + height} role="img" aria-labelledby={id + '-title'}
        onPointerMove={event => { if (event.pointerType === 'mouse') setHoverSpot(spotAt(event)); }}
        onPointerLeave={() => setHoverSpot(null)} onClick={event => {
          const picked = spotAt(event);
          if (picked !== null) select(picked);
        }}>
        <title id={id + '-title'}>{metrics[metric].label} by spot with other assumptions held fixed</title>
        <defs><linearGradient id={id + '-fill'} x2="0" y2="100%">
          <stop stopColor="#ff3654" stopOpacity=".17"/><stop offset="1" stopColor="#ff3654" stopOpacity="0"/>
        </linearGradient></defs>
        {yTicks.map(value => <g key={value}><line x1={left} x2={right} y1={y(value)} y2={y(value)} className="focus-bs__grid"/>
          <text x={left - 8} y={y(value) + 4} textAnchor="end">{readableNumber(value)}</text></g>)}
        {xTicks.map(index => {
          const spot = chart.low + (chart.high - chart.low) * index / (xTicks.length - 1);
          return <text key={index} x={x(spot)} y={bottom + 20} textAnchor="middle">{number(spot, 3)}</text>;
        })}
        <path d={line('value') + ' L' + right + ',' + bottom + ' L' + left + ',' + bottom + 'Z'} fill={'url(#' + id + '-fill)'}/>
        {comparison && <path d={line('reference')} className="focus-bs__reference-line"/>}
        <path d={line('value')} className="focus-bs__price-line"/>
        {current.strike >= chart.low && current.strike <= chart.high && <line x1={x(current.strike)} x2={x(current.strike)}
          y1={top} y2={bottom} className="focus-bs__strike"><title>Strike {number(current.strike, 6)} {current.currency}</title></line>}
        <line x1={cursorX} x2={cursorX} y1={top} y2={bottom} className="focus-bs__cursor"/>
        {comparison && <circle cx={x(comparison.parameters.spot)} cy={y(measured(comparison.option, metric))}
          r={4} className="focus-bs__reference-point" data-reference-spot={comparison.parameters.spot}>
          <title>{'Reference · S ' + number(comparison.parameters.spot, 6) + ' · ' + metrics[metric].label + ' ' + readableNumber(measured(comparison.option, metric))}</title>
        </circle>}
        <circle cx={cursorX} cy={cursorY} r={5} className="focus-bs__current-point"/>
        <text className="focus-bs__point-text" x={cursorX + (cursorX > right - 60 ? -10 : 10)} y={Math.max(top + 10, cursorY - 10)}
          textAnchor={cursorX > right - 60 ? 'end' : 'start'}>{readableNumber(price)}</text>
        {hoverSpot !== null && hoveredValue !== null && <circle cx={x(hoverSpot)} cy={y(hoveredValue)} r={4} className="focus-bs__hover-point"/>}
      </svg>
    </div>
    <div className="focus-bs__caption" id={id + '-caption'}>
      <span>Click the curve or use ← → to change spot.</span>
      <span className="focus-bs__readout">S {readableNumber(hoverSpot ?? current.spot)} {current.currency} · {metrics[metric].label} {readableNumber(hoveredValue ?? price)}</span>
    </div>
  </>;
}

type ExplorerProps = {
  input: any;
  live: BlackScholesSnapshot | null;
  error: string | null;
  reference: BlackScholesSnapshot | null;
  onReference: (reference: BlackScholesSnapshot | null) => void;
  onChange: (field: NumericField, value: number) => void;
  onOptionType: (type: OptionType) => void;
  onReset: () => void;
};

export default function BlackScholesExplorer({ input, live, error, reference, onReference, onChange, onOptionType, onReset }: ExplorerProps) {
  const [metric, setMetric] = useState<Metric>('price');
  const [editing, setEditing] = useState<EditField | null>(null);
  const comparison = live && sameUnits(live, reference) ? reference : null;
  const priceChange = live && comparison ? live.option.price - comparison.option.price : null;
  const open = (field: EditField, active: boolean) => setEditing(previous => active ? field : previous === field ? null : previous);
  const numeric = (field: NumericField, label: string, valueText: string, value: number, unit: string, min: number, max: number, rangeMin: number, rangeMax: number, step: number) =>
    <AssumptionPopover label={label} valueText={valueText} open={editing === field} onOpenChange={active => open(field, active)}>
      <NumericAssumption label={label} unit={unit} value={value} min={min} max={max} rangeMin={rangeMin} rangeMax={rangeMax}
        step={step} onChange={next => onChange(field, next)}/>
    </AssumptionPopover>;
  const currency = live?.parameters.currency || (/^[A-Z]{3}$/.test(input.currency) ? input.currency : 'USD');
  const dayCount = input.maturityYears * 365;
  const expiry = dayCount === 365 ? '1 year' : number(dayCount, 5) + (dayCount === 1 ? ' day' : ' days');
  const volatility = (live?.parameters.volatility ?? input.volatility ?? 0) * 100;
  const isImplied = input.quoteMode === 'market_price';
  return <section className="focus-bs" aria-label="Black–Scholes Explorer" data-bs-explorer="true">
    <div className="focus-bs__metric">
      <div>
        <p className="focus-canvas__eyebrow">Theoretical {input.optionType} price</p>
        <div className="focus-bs__quote"><output aria-label="Theoretical option price" data-explorer-value={live?.option.price ?? ''}>
          {live ? money(live.option.price, currency, 2, 2) : '—'}
        </output><span>{currency} / option unit</span></div>
        {priceChange !== null && <p className="focus-bs__difference" data-focus-reference-change={priceChange}>{priceChange > 0 ? '+' : ''}{money(priceChange, currency, 2, 2)} vs reference</p>}
        {live && reference && !comparison && <p className="focus-bs__condition">Reference retained in {reference.parameters.currency}. Use the same currency to compare.</p>}
        {isImplied && live && <p className="focus-bs__condition">{number(volatility, 4)}% implied volatility from the observed option price.</p>}
      </div>
      <div className="focus-bs__actions">
        <button type="button" className="focus-canvas__outline" aria-pressed={Boolean(reference)} disabled={!reference && !live}
          onClick={() => onReference(reference ? null : live)}>{reference ? '× Clear comparison' : '+ Compare scenario'}</button>
        <button type="button" className="focus-bs__reset" onClick={() => { setEditing(null); setMetric('price'); onReset(); }}>Reset</button>
      </div>
    </div>
    <p className="focus-statement">
      A <AssumptionPopover label="Option type" valueText={'European ' + input.optionType} open={editing === 'optionType'} onOpenChange={active => open('optionType', active)}>
        <select className="focus-bs__select" data-assumption-primary aria-label="European option type" value={input.optionType}
          onChange={event => onOptionType(event.currentTarget.value as OptionType)}><option value="call">European call</option><option value="put">European put</option></select>
      </AssumptionPopover>{' at spot '}
      {numeric('spot', 'Spot', money(input.spot, currency, 5), input.spot, currency, 1e-8, 1e12, Math.max(1e-8, Math.min(input.spot, input.strike * .5)), Math.min(1e12, Math.max(input.spot, input.strike * 1.5)), .01)}
      {' and strike '}
      {numeric('strike', 'Strike', money(input.strike, currency, 5), input.strike, currency, 1e-8, 1e12, Math.max(1e-8, Math.min(input.strike, input.spot * .5)), Math.min(1e12, Math.max(input.strike, input.spot * 1.5)), .01)}
      {', with '}
      {isImplied
        ? numeric('marketPrice', 'Observed option price', money(input.marketPrice, currency, 5) + ' observed price', input.marketPrice, currency, 0, 1e12, 0, Math.min(1e12, Math.max(100, input.marketPrice * 2)), .01)
        : numeric('volatility', 'Volatility', number(volatility, 5) + '% volatility', volatility, '%', 0, 500, 0, Math.max(80, volatility), .1)}
      {' and '}
      {numeric('maturityDays', 'Time to expiry', expiry, dayCount, 'days', 0, 10950, 0, Math.max(730, dayCount), 1)}
      {' to expiry.'}
    </p>
    {live && (live.option.limit !== 'closed_form' || input.riskFreeRate !== .05 || input.dividendYield !== 0) && <p className="focus-bs__condition">
      Continuous r {number(input.riskFreeRate * 100)}% · q {number(input.dividendYield * 100)}% · ACT/365F
      {live.option.limit !== 'closed_form' ? ' · ' + live.option.limit.replaceAll('_', ' ') : ''}
    </p>}
    {error && <p className="focus-bs__error" role="alert">{error}</p>}
    {live && <>
      <div className="focus-bs__chart-toolbar">
        <label>Display <select className="focus-bs__select" aria-label="Display measure" value={metric} onChange={event => setMetric(event.currentTarget.value as Metric)}>
          {metricNames.map(key => <option key={key} value={key}>{metrics[key].label}</option>)}
        </select></label>
        <div className="focus-bs__legend"><span>Current</span>{comparison && <span className="is-reference">Reference</span>}</div>
      </div>
      <BlackScholesCurve live={live} reference={reference} metric={metric} onSelectSpot={spot => onChange('spot', spot)}/>
      {comparison && <p className="focus-bs__reference-note">Reference · {comparison.parameters.optionType} · S {number(comparison.parameters.spot)} · K {number(comparison.parameters.strike)} · σ {number(comparison.parameters.volatility * 100)}% · {number(comparison.parameters.maturityYears * 365)} days · r {number(comparison.parameters.riskFreeRate * 100)}% · q {number(comparison.parameters.dividendYield * 100)}%</p>}
      <div className="focus-bs__interpretation"><span className="focus-canvas__eyebrow">Read the curve</span><p>{metrics[metric].explanation}</p></div>
    </>}
  </section>;
}

export function BlackScholesLiveAnalysis({ live, reference }: { live: BlackScholesSnapshot; reference: BlackScholesSnapshot | null }) {
  const comparison = sameUnits(live, reference) ? reference : null;
  return <section className="focus-bs__analysis" aria-label="Current unit price and sensitivities">
    <h2>Price &amp; sensitivities</h2>
    <p className="focus-canvas__lead">Unit values at the current assumptions. Run the detailed analysis for signed positions, exact shocks and evidence.</p>
    <div className="focus-bs__analysis-scroll">
      <table>
        <thead><tr><th scope="col">Measure</th><th scope="col">Current</th>{comparison && <th scope="col">Reference</th>}<th scope="col">Unit</th></tr></thead>
        <tbody>{metricNames.map(key => <tr key={key}>
          <th scope="row">{metrics[key].label}</th><td>{number(measured(live.option, key), 8)}</td>
          {comparison && <td>{number(measured(comparison.option, key), 8)}</td>}
          <td>{metrics[key].unit}</td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>;
}
