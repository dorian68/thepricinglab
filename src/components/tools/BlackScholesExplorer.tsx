import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { blackScholesOption, normalizeBlackScholesInput, solveImpliedVolatility } from '@/lib/blackScholes.mjs';
import ToolInput from './ToolInput';

type Metric = 'price' | 'delta' | 'gamma' | 'vega' | 'theta';
type Change = 'spot' | 'volatility' | 'maturityDays';
const metrics: Record<Metric, { label: string; unit: string; explanation: string }> = {
  price: { label: 'Price', unit: 'per option unit', explanation: 'The current European option value, before position size or transaction costs.' },
  delta: { label: 'Delta', unit: 'per spot unit', explanation: 'The local change in option price for a one-unit rise in spot.' },
  gamma: { label: 'Gamma', unit: 'delta per spot unit', explanation: 'How quickly delta changes as spot moves. Its shape depends on volatility and time to expiry.' },
  vega: { label: 'Vega', unit: 'per +1 vol point', explanation: 'The local change in option price for a one percentage-point rise in annual volatility.' },
  theta: { label: 'Theta', unit: 'per calendar day', explanation: 'The local price change for one calendar day elapsed, with other assumptions fixed.' },
};
const number = (value: number, digits = 4) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(value);
const measured = (input: any) => {
  const normalized = normalizeBlackScholesInput(input);
  const volatility = normalized.quoteMode === 'market_price' ? solveImpliedVolatility(normalized).volatility : normalized.volatility;
  const parameters = { ...normalized, volatility };
  return { parameters, option: blackScholesOption(parameters) };
};
const valueOf = (option: any, metric: Metric): number => metric === 'price' ? option.price : option.greeks[metric];

export default function BlackScholesExplorer({ input, onChange }: { input: any; onChange: (field: Change, value: number) => void }) {
  const [metric, setMetric] = useState<Metric>('price');
  const [reference, setReference] = useState<any>(() => { try { return measured(input); } catch { return null; } });
  const [inspected, setInspected] = useState<number | null>(null);
  const chartRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 800, height: 330 });
  const id = useId();
  useEffect(() => {
    const element = chartRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const live = useMemo(() => { try { return { value: measured(input), error: null }; } catch (error) { return { value: null, error: error instanceof Error ? error.message : 'Check the declared assumptions.' }; } }, [input]);
  const comparable = !!live.value && !!reference && live.value.parameters.currency === reference.parameters.currency && live.value.parameters.optionType === reference.parameters.optionType && live.value.parameters.strike === reference.parameters.strike;
  const chart = useMemo(() => {
    if (!live.value) return null;
    const current = live.value.parameters;
    const baseSpot = comparable ? reference.parameters.spot : current.spot;
    const low = Math.max(1e-8, Math.min(current.spot, baseSpot) * .5);
    const high = Math.min(1e12, Math.max(current.spot, baseSpot) * 1.5);
    const points = Array.from({ length: 61 }, (_, index) => {
      const spot = low + (high - low) * index / 60;
      return { spot, value: valueOf(blackScholesOption({ ...current, spot }), metric), reference: comparable ? valueOf(blackScholesOption({ ...reference.parameters, spot }), metric) : null };
    });
    const values = points.flatMap(point => point.reference === null ? [point.value] : [point.value, point.reference]);
    values.push(valueOf(live.value.option, metric));
    if (comparable) values.push(valueOf(reference.option, metric));
    const min = Math.min(...values), max = Math.max(...values);
    const padding = Math.max((max - min) * .13, Math.abs(max) * .03, 1e-6);
    return { points, low, high, min: ['price', 'gamma', 'vega'].includes(metric) ? Math.max(0, min - padding) : min - padding, max: max + padding };
  }, [live, reference, comparable, metric]);
  const currentValue = live.value ? valueOf(live.value.option, metric) : null;
  const referenceValue = comparable ? valueOf(reference.option, metric) : null;
  const change = currentValue !== null && referenceValue !== null ? currentValue - referenceValue : null;
  const left = size.width < 400 ? 45 : 55, right = size.width - 18, top = 18, bottom = size.height - 36;
  const x = (spot: number) => left + (spot - chart!.low) / (chart!.high - chart!.low) * (right - left);
  const y = (value: number) => bottom - (value - chart!.min) / (chart!.max - chart!.min) * (bottom - top);
  const line = (key: 'value' | 'reference') => chart!.points.map((point, index) => `${index ? 'L' : 'M'}${x(point.spot).toFixed(2)},${y(point[key]!).toFixed(2)}`).join(' ');
  const selected = chart && live.value ? inspected === null ? { spot: live.value.parameters.spot, value: currentValue! } : chart.points[inspected] : null;
  const inspectKey = (event: React.KeyboardEvent) => {
    if (!chart || !live.value) return;
    const initial = Math.round((live.value.parameters.spot - chart.low) / (chart.high - chart.low) * 60);
    const index = inspected ?? initial;
    if (event.key === 'Escape') setInspected(null);
    else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      setInspected(event.key === 'Home' ? 0 : event.key === 'End' ? 60 : Math.max(0, Math.min(60, index + (event.key === 'ArrowRight' ? 1 : -1))));
    }
  };
  const slider = (field: Change, label: string, value: number, min: number, max: number, step: number, unit: string, disabled = false) => <label className="bs-explorer__control">
    <span>{label}<span className="bs-explorer__exact"><ToolInput aria-label={'Explorer ' + label} type="number" step="any" min={field === 'spot' ? 1e-8 : min} max={field === 'spot' ? 1e12 : field === 'volatility' ? 500 : 10950} value={value} disabled={disabled} onChange={event => onChange(field, Number(event.target.value))}/><span>{unit}</span></span></span>
    <input type="range" aria-label={'Explorer ' + label + ' slider'} min={min} max={max} step={step} disabled={disabled} value={Math.max(min, Math.min(max, value))} onChange={event => onChange(field, Number(event.target.value))}/>
  </label>;

  return <section className="bs-explorer" aria-labelledby={id + '-heading'} data-bs-explorer="true">
    <div className="bs-explorer__heading"><div><p className="bs-explorer__eyebrow">Explore the model</p><h2 id={id + '-heading'}>A price. <em>A changing landscape.</em></h2></div><a href="#bs-full-lab">Full pricing &amp; IV lab <span aria-hidden="true">↗</span></a></div>
    <div className="bs-explorer__metrics" role="group" aria-label="Explorer metric">{(Object.keys(metrics) as Metric[]).map(key => <button key={key} type="button" aria-label={'Explorer ' + metrics[key].label} aria-pressed={metric === key} onClick={() => { setMetric(key); setInspected(null); }}>{metrics[key].label}</button>)}</div>
    <div className="bs-explorer__workspace">
      <div className="bs-explorer__visual">
        <div className="bs-explorer__readout"><div><span>{metrics[metric].label} · {input.optionType === 'put' ? 'European put' : 'European call'}</span><output aria-label={'Explorer current ' + metrics[metric].label} data-explorer-value={currentValue ?? ''}>{currentValue === null ? '—' : number(currentValue, 6)}</output><small>{['price', 'vega', 'theta'].includes(metric) ? input.currency + ' · ' : ''}{metrics[metric].unit}</small></div><div className="bs-explorer__difference"><span>Change from reference</span><output aria-label="Explorer change from reference">{change === null ? '—' : (change > 0 ? '+' : '') + number(change, 6)}</output><small>{comparable ? 'Exact repricing, same contract' : 'Set a reference for this contract'}</small></div></div>
        <div ref={chartRef} className="bs-explorer__chart" role="group" tabIndex={0} aria-label="Inspect Black–Scholes curve" aria-describedby={id + '-keys'} onKeyDown={inspectKey}>
          {chart && live.value && selected ? <svg viewBox={`0 0 ${size.width} ${size.height}`} role="img" aria-labelledby={id + '-chart-title'} onPointerLeave={() => setInspected(null)} onPointerMove={event => { const bounds = event.currentTarget.getBoundingClientRect(); setInspected(Math.max(0, Math.min(60, Math.round(((event.clientX - bounds.left) / bounds.width * size.width - left) / (right - left) * 60)))); }}>
            <title id={id + '-chart-title'}>{metrics[metric].label} against spot, holding the other assumptions fixed</title>
            <desc>61 canonical Black–Scholes–Merton calculations. The solid line uses current assumptions; the dashed line is the explicitly saved reference.</desc>
            {[0, .25, .5, .75, 1].map(f => { const value = chart.min + (chart.max - chart.min) * f; return <g key={f}><line x1={left} x2={right} y1={y(value)} y2={y(value)} className="bs-explorer__grid"/><text x={left - 9} y={y(value) + 4} textAnchor="end">{number(value, metric === 'gamma' ? 3 : 2)}</text></g>; })}
            {[chart.low, (chart.low + chart.high) / 2, chart.high].map((value, index) => <text key={value} x={x(value)} y={bottom + 24} textAnchor={index === 0 ? 'start' : index === 2 ? 'end' : 'middle'}>{number(value, 2)}</text>)}
            {comparable && <path d={line('reference')} className="bs-explorer__reference"/>}
            <path d={line('value')} className="bs-explorer__line"/>
            {input.strike >= chart.low && input.strike <= chart.high && <line x1={x(input.strike)} x2={x(input.strike)} y1={top} y2={bottom} className="bs-explorer__strike"/>}
            <line x1={x(selected.spot)} x2={x(selected.spot)} y1={top} y2={bottom} className="bs-explorer__cursor"/>
            <circle cx={x(selected.spot)} cy={y(selected.value)} r={9} className="bs-explorer__halo"/><circle cx={x(selected.spot)} cy={y(selected.value)} r={4} className="bs-explorer__point"/>
          </svg> : <p className="bs-explorer__error" role="status">{live.error}</p>}
        </div>
        <div className="bs-explorer__chart-caption"><span><i/>Current <i className="is-reference"/>Reference <i className="is-strike"/>Strike K={number(input.strike, 2)}</span><span>Spot · {input.currency}</span></div>
        <p id={id + '-keys'} className="bs-explorer__inspection">{selected ? `${inspected === null ? 'Current point' : 'Inspected point'} · S ${number(selected.spot, 3)} → ${metrics[metric].label} ${number(selected.value, 6)}` : 'A valid set of assumptions is needed.'}<span>Hover or ← / → · Esc to return</span></p>
      </div>
      <div className="bs-explorer__controls">
        <h3>Move one assumption.</h3>
        <p>These controls share the exact inputs of the full lab below. Values are per option unit.</p>
        {slider('spot', 'Spot', input.spot, Math.max(1e-8, (reference?.parameters.spot || 100) * .5), Math.min(1e12, (reference?.parameters.spot || 100) * 1.5), .1, input.currency)}
        {slider('volatility', 'Volatility', input.quoteMode === 'market_price' ? (live.value?.parameters.volatility || 0) * 100 : input.volatility * 100, 0, Math.min(500, Math.max(80, input.volatility * 100 || 0)), .1, '%', input.quoteMode === 'market_price')}
        {input.quoteMode === 'market_price' && <p className="bs-explorer__iv-note">Volatility is solved from the observed price. Use Price mode in the full lab to set σ directly.</p>}
        {slider('maturityDays', 'Time to expiry', input.maturityYears * 365, 0, Math.max(730, input.maturityYears * 365), 1, 'days')}
        <div className="bs-explorer__reference-note"><span>Reference</span><p>{reference ? `S ${number(reference.parameters.spot, 2)} · σ ${number(reference.parameters.volatility * 100, 2)}% · ${number(reference.parameters.maturityYears * 365, 1)} days · ${reference.parameters.currency} ${reference.parameters.optionType}` : 'No valid reference yet.'}</p><button type="button" disabled={!live.value} onClick={() => setReference(live.value)}>Set current as reference</button></div>
      </div>
    </div>
    <p className="bs-explorer__interpretation">{metrics[metric].explanation} <span>European exercise · ACT/365F · continuous r and q · no live market feed.</span></p>
  </section>;
}
