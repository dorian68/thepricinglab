import React, { useId, useMemo, useState } from 'react';
import { blackScholesOption } from '../lib/blackScholes.mjs';
import './gammaCourseExplorer.css';

const STRIKE = 100;
const MAX_GAMMA = 0.4;
const gammaAt = (spot, days) => blackScholesOption({
  optionType: 'call', spot, strike: STRIKE, maturityYears: days / 365,
  volatility: 0.2, riskFreeRate: 0, dividendYield: 0,
}).greeks.gamma;

const COPY = {
  fr: ['Gamma près de l’échéance', 'Rapprochez le spot du strike ou réduisez la maturité pour observer la concentration du Gamma.',
    'Maturité', 'jour', 'Gamma du call Black–Scholes en fonction du spot', 'variation du Delta par USD de spot', 'Call européen pédagogique.'],
  en: ['Gamma near expiry', 'Move the spot toward the strike or shorten expiry to see where Gamma concentrates.',
    'Time to expiry', 'day', 'Black–Scholes call Gamma against spot', 'change in Delta per USD of spot', 'Teaching scenario for a European call.'],
};

export default function GammaCourseExplorer({ language = 'en' }) {
  const [title, intro, expiry, unit, graphLabel, gammaUnit, note] = COPY[language] || COPY.en;
  const [spot, setSpot] = useState(100);
  const [days, setDays] = useState(14);
  const titleId = useId();
  const points = useMemo(() => Array.from({ length: 81 }, (_, index) => {
    const level = 60 + index;
    return [level, gammaAt(level, days)];
  }), [days]);
  const x = level => 50 + (level - 60) * 5.2;
  const y = gamma => 130 - gamma / MAX_GAMMA * 110;
  const gamma = gammaAt(spot, days);
  return <section className="course-gamma-explorer" aria-labelledby={titleId}>
    <h3 id={titleId}>{title}</h3>
    <p>{intro}</p>
    <div className="course-gamma-controls">
      <label>Spot <output>{spot} USD</output><input type="range" min="60" max="140" value={spot} onChange={event => setSpot(Number(event.target.value))}/></label>
      <label>{expiry} <output>{days} {unit}{days === 1 ? '' : 's'}</output><input type="range" min="1" max="365" value={days} onChange={event => setDays(Number(event.target.value))}/></label>
    </div>
    <svg viewBox="0 0 480 156" role="img" aria-label={graphLabel}>
      {[0, 0.2, MAX_GAMMA].map(level => <g key={level}>
        <line x1="50" y1={y(level)} x2="466" y2={y(level)}/>
        <text x="44" y={y(level) + 4} textAnchor="end">{level.toFixed(1)}</text>
      </g>)}
      <line x1={x(STRIKE)} y1="20" x2={x(STRIKE)} y2="130" strokeDasharray="4 4"/>
      <polyline points={points.map(([level, value]) => x(level) + ',' + y(value)).join(' ')}/>
      <circle cx={x(spot)} cy={y(gamma)} r="4"/>
      {[60, 100, 140].map(level => <text key={level} x={x(level)} y="150" textAnchor="middle">{level}</text>)}
    </svg>
    <p className="course-gamma-value"><strong>Γ {gamma.toPrecision(4)}</strong> · {gammaUnit}</p>
    <p>{note} K = 100 USD, σ = 20 %, r = q = 0, ACT/365F.</p>
  </section>;
}
