import React, { useEffect, useId, useRef, useState } from 'react';
import { analyzePayoffStrategy, PAYOFF_STRATEGY_ENGINE_VERSION } from '../lib/payoffStrategy.mjs';
import PortfolioConstructionWorkspace from './PortfolioConstructionWorkspace';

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

function Contributions({ analysis, greek, mode, selectedLeg, onSelectLeg }) {
  const titleId = useId();
  const figure = useRef(null);
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const element = figure.current;
    if (!element) return;
    const measure = () => { if (element.clientWidth > 0) setCompact(element.clientWidth <= 520); };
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
  return <figure ref={figure} className="risk-lab-figure portfolio-contribution-figure">
    <figcaption id={titleId}><strong>{GREEKS[greek].title} by position</strong><span>{mode === 'gross' ? 'Absolute exposure' : 'Signed exposure'} · {GREEKS[greek].unit}</span></figcaption>
    <svg viewBox={`0 0 ${compact ? 520 : 760} ${height}`} role="img" aria-labelledby={titleId}>
      <line x1={zero} x2={zero} y1="16" y2={height - 24} stroke="#778597"/>
      {rows.map(({ leg, value }, index) => {
        const shown = mode === 'gross' ? Math.abs(value) : value;
        const width = Math.abs(shown) / max * span;
        const y = 31 + index * rowHeight;
        return <g key={leg.id} opacity={!selectedLeg || selectedLeg === leg.id ? 1 : .58} onClick={() => onSelectLeg?.(leg.id)} style={{ cursor: 'pointer' }}>
          <text x="5" y={y + 4} style={compact ? { fontSize: 24 } : undefined}>{index + 1}. {leg.side === 'long' ? '+' : '−'}{compact ? '' : `${leg.quantity} `}{leg.type}</text>
          <rect x={shown < 0 ? zero - width : zero} y={y - 10} width={width} height="17" rx="2" fill={value < 0 ? '#a7b6c9' : '#ff3654'}/>
        </g>;
      })}
      <text x={zero} y={height - 4} textAnchor="middle" style={compact ? { fontSize: 24 } : undefined}>0</text>
    </svg>
  </figure>;
}

export default function PortfolioGreeks({ title, eyebrow, description, methodology }) {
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

  const addPosition = () => {
    if (busy || legs.length >= 20) return null;
    const id = `leg-${nextId.current++}`;
    setLegs(previous => [...previous, { id, type: 'call', side: 'long', strike: values.spot, quantity: '1' }]);
    return id;
  };
  return <PortfolioConstructionWorkspace title={title} eyebrow={eyebrow} description={description} methodology={methodology}
    values={values} legs={legs} setLegs={setLegs} set={set} setLeg={setLeg} addPosition={addPosition}
    greek={greek} setGreek={setGreek} mode={mode} setMode={setMode} execution={execution} snapshot={snapshot}
    stale={stale} busy={busy} run={run} exportEvidence={exportEvidence} exposuresId={exposuresId}
    metrics={GREEKS} format={format} signed={signed} Contributions={Contributions}/>;
}
