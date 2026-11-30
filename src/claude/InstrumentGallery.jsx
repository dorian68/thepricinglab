import React, { useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { blackScholesOption } from '../lib/blackScholes.mjs';
import './instrumentGallery.css';

const domains = ['Derivatives', 'Volatility', 'Risk & Hedging', 'Rates & Fixed Income', 'Quantitative Methods', 'Portfolio Analytics'];
const [derivatives, volatility, risk, rates, methods, portfolio] = domains;
const instruments = {
  'bs-pricer': ['Black–Scholes & Greeks Explorer', 'What determines the price of an option?', [derivatives, volatility, risk], 'Explorer · Full Lab', 'European vanilla · Price and sensitivities'],
  payoff: ['Payoff Studio', 'What risk am I actually taking?', [derivatives, risk, portfolio], 'Explorer · Full Lab', 'Multi-leg strategies · Payoff and net P&L'],
  mc: ['Monte Carlo Laboratory', 'How does uncertainty become an estimate?', [methods, risk], 'Simulator · Full Lab', 'Seeded paths · Risk-neutral pricing and physical risk'],
  'iv-calc': ['Volatility Analytics', 'Why do volatility estimators disagree?', [volatility, methods], 'Explorer · Full Lab', 'OHLC data · Realized volatility'],
  calib: ['Model Calibration Lab', 'How does a model fit the market?', [volatility, methods], 'Full Lab', 'Observed quotes · Fit and residuals'],
  binomial: ['Binomial Tree Explorer', 'How does backward induction determine an option price?', [derivatives, methods], 'Explorer · Full Lab', 'CRR tree · European and American exercise'],
  volsurface: ['Volatility Surface Studio', 'Why does implied volatility vary across strikes and maturities?', [volatility, derivatives], 'Explorer · Full Lab', 'Total variance · Smiles and term structure'],
  bond: ['Bond Pricing & Risk Explorer', 'Why does a bond lose value when yields rise?', [rates, risk], 'Explorer · Full Lab', 'Cash flows · Clean price, yield and DV01'],
  curve: ['Yield Curve Studio', 'How is a yield curve built from market instruments?', [rates, methods], 'Explorer · Full Lab', 'Deposits, futures and swaps · Zero and forward rates'],
  'delta-hedging': ['Delta Hedging Simulator', 'Can you replicate an option through dynamic hedging?', [risk, derivatives], 'Simulator', 'One seeded path · Discrete hedging'],
  'pnl-attribution': ['P&L Attribution Lab', 'What actually explains your P&L?', [risk, derivatives], 'Explorer', 'Exact repricing · Greek approximation and residual'],
  'portfolio-greeks': ['Portfolio Greeks & Risk Aggregator', 'What is the actual exposure of your book?', [portfolio, risk], 'Explorer', 'Signed leg contributions · Shared spot and currency'],
};

const pricing = Array.from({ length: 41 }, (_, index) => {
  const spot = 55 + index * 2.25;
  const value = blackScholesOption({ spot, strike: 100, maturityYears: 1, riskFreeRate: .03, volatility: .22 }).price;
  return [10 + 7.5 * index, 127 - value * 2.2];
});
const line = points => points.map(([x, y]) => x + ',' + y).join(' ');

function InstrumentSignature({ id, featured = false }) {
  let drawing;
  if (id === 'bs-pricer') {
    drawing = <><polyline className="ig-plot-context" points="10,127 155,127 310,20"/><polyline points={line(pricing)}/><circle cx={pricing[20][0]} cy={pricing[20][1]} r="4" className="ig-plot-point"/></>;
  } else if (id === 'payoff') {
    drawing = <><polyline className="ig-plot-context" points="10,110 106,110 310,26"/><polyline className="ig-plot-context" points="10,113 212,113 310,71"/><polyline points="10,106 106,106 212,31 310,31"/></>;
  } else if (id === 'mc' || id === 'delta-hedging') {
    let seed = 937;
    drawing = Array.from({ length: id === 'mc' ? 8 : 2 }, (_, path) => {
      let level = 72;
      const points = Array.from({ length: 25 }, (_, step) => {
        seed = (1664525 * seed + 1013904223) >>> 0;
        if (step) level += (seed / 2 ** 32 - .48) * 24;
        return [10 + 12.5 * step, level];
      });
      return <polyline key={path} points={line(points)} className={path ? 'ig-plot-context' : undefined}/>;
    });
  } else if (id === 'iv-calc') {
    drawing = Array.from({ length: 12 }, (_, index) => {
      const centre = 92 - index * 4 + 16 * Math.sin(index * 1.6);
      const x = 21 + 25 * index;
      return <g key={index} className={index % 3 ? undefined : 'ig-plot-context'}><path d={'M' + x + ',' + (centre - 16) + 'v32'}/><rect x={x - 5} y={centre - 8} width="10" height="16"/></g>;
    });
  } else if (id === 'calib') {
    const fit = Array.from({length: 17}, (_, i) => [11 + i * 18, 54 + 43 * Math.sin(i / 16 * Math.PI)]);
    drawing = <><polyline points={line(fit)}/>{fit.filter((_, i) => i % 2 === 0).map(([x, y], i) => <circle key={x} cx={x} cy={y + 6 * Math.sin(i * 3.2)} r="3" className="ig-plot-point"/>)}</>;
  } else if (id === 'binomial') {
    drawing = Array.from({length:5}, (_, step) => Array.from({length:step + 1}, (_, up) => {
      const x = 15 + step * 70;
      const y = 69 + (step - 2 * up) * 13;
      return <g key={step + '-' + up}>{step < 4 && <path d={'M' + x + ',' + y + 'l70,-13 M' + x + ',' + y + 'l70,13'} className="ig-plot-context"/>}<circle cx={x} cy={y} r="3.3" className="ig-plot-point"/></g>;
    }));
  } else if (id === 'volsurface') {
    const project = (x, t) => [12 + x * 226 + t * 70, 127 - t * 38 - (x - .52) ** 2 * (112 + 45 * t)];
    drawing = <>{Array.from({ length: 8 }, (_, j) => <polyline key={j} points={line(Array.from({ length: 25 }, (_, i) => project(i / 24, j / 7)))} className={j === 3 ? undefined : 'ig-plot-context'}/>)}{Array.from({ length: 19 }, (_, i) => <polyline key={i} points={line(Array.from({ length: 8 }, (_, j) => project(i / 18, j / 7)))} className="ig-plot-context"/>)}</>;
  } else if (id === 'bond') {
    drawing = <><path d="M10,114H310" className="ig-plot-context"/>{[42, 100, 158, 216, 274].map((x, i) => {
      const y = i === 4 ? 25 : 89;
      return <path key={x} d={'M' + x + ',114V' + y + 'm-4,5 4,-5 4,5'}/>;
    })}</>;
  } else if (id === 'curve') {
    const nodes = [112, 95, 78, 70, 53, 48, 41].map((y, i) => [14 + i * 49, y]);
    drawing = <><polyline points={line(nodes)}/>{nodes.map(([x,y]) => <circle key={x} cx={x} cy={y} r="3" className="ig-plot-point"/>)}</>;
  } else if (id === 'pnl-attribution') {
    drawing = <>{[[16, 85, 39], [78, 50, 35], [140, 27, 23], [202, 27, 19], [264, 46, 78]].map(([x,y,height]) => <rect key={x} x={x} y={y} width="38" height={height} className="ig-plot-bar"/>)}</>;
  } else if (id === 'portfolio-greeks') {
    drawing = <><path d="M10 69H310" className="ig-plot-context"/>{[34, -26, 19, -45, 37, 22, -19].map((value, i) => <rect key={i} x={21 + i * 41} y={value > 0 ? 69 - value : 69} width="21" height={Math.abs(value)} className="ig-plot-bar"/>)}</>;
  }
  return <figure className={'ig-signature' + (featured ? ' ig-signature-featured' : '')}>
    <svg viewBox="0 0 320 140" aria-hidden="true" focusable="false">{drawing}</svg>
    {featured && <figcaption>Illustrative European call at fixed volatility</figcaption>}
  </figure>;
}

export default function InstrumentGallery({ tools, entitlement, planLabels }) {
  const [domain, setDomain] = useState('');
  const [experience, setExperience] = useState('');
  const [query, setQuery] = useState('');
  const featured = tools.find(tool => tool.id === 'bs-pricer');
  const needle = query.trim().toLowerCase();
  const records = tools.map(tool => ({ tool, data: instruments[tool.id] })).filter(({ data }) => data);
  const matches = records.filter(({ tool, data }) => (!domain || data[2].includes(domain))
    && (!experience || (experience === 'Calculators' ? tool.cat === experience : data[3].split(' · ').includes(experience)))
    && (!needle || [data[0], data[1], data[3], data[4], ...data[2], tool.id, tool.name, tool.desc].join(' ').toLowerCase().includes(needle)));
  const sections = domain ? [domain] : domains;
  const accessLabel = tool => tool.tier === 'free' ? 'Free' : (planLabels[tool.tier] || tool.tier) + (entitlement.has(tool.tier) ? ' · Available' : ' required');
  const clear = () => { setDomain(''); setExperience(''); setQuery(''); };

  return <div className="container page instrument-gallery">
    <nav aria-label="Breadcrumb" className="ig-breadcrumb"><Link to="/">Home</Link><span aria-hidden="true">/</span><span>Tools</span></nav>
    <header className="ig-opening">
      <div>
        <h1>Instrument <em>Gallery</em></h1>
        <p>Explore the relationship between an assumption, a calculation and the risk it creates.</p>
        <a href="#instrument-browser" className="ig-index-link">Find an instrument <span aria-hidden="true">↓</span></a>
      </div>
      {featured && <Link className="ig-spotlight" to="/tools/bs-pricer">
        <InstrumentSignature featured id="bs-pricer"/>
        <span className="ig-spotlight-copy"><strong>Black–Scholes &amp; Greeks</strong><span>Open the free explorer <ArrowUpRight size={17} aria-hidden="true"/></span></span>
      </Link>}
    </header>
    <section className="ig-browser" id="instrument-browser" aria-labelledby="ig-browser-title">
      <div className="ig-search-header">
        <h2 id="ig-browser-title">What do you want to understand?</h2>
        <div className="ig-search">
          <label><Search size={16} aria-hidden="true"/><input type="search" aria-label="Search instruments" placeholder="Search instruments" value={query} onChange={event => setQuery(event.target.value)}/></label>
          <select aria-label="Experience type" value={experience} onChange={event => setExperience(event.target.value)}>
            <option value="">All experiences</option><option>Calculators</option><option value="Explorer">Explorers</option><option value="Simulator">Simulators</option><option value="Full Lab">Full Labs</option>
          </select>
        </div>
      </div>
      <div className="ig-domains" role="group" aria-label="Financial domains">
        {['', ...domains].map(item => <button key={item} type="button" aria-pressed={domain === item} onClick={() => setDomain(item)}>{item || 'All domains'}</button>)}
      </div>
      <p className="ig-count" role="status">{matches.length} {matches.length === 1 ? 'instrument' : 'instruments'} <span>Illustrative figures throughout the gallery</span></p>
      {!matches.length && <div className="ig-empty"><p>No instrument matches these filters.</p><button className="btn btn-outline" type="button" onClick={clear}>Clear filters</button></div>}
      {sections.map(item => {
        const rows = matches.filter(({ data }) => domain || data[2][0] === item);
        return rows.length > 0 && <section className="ig-section" key={item} aria-label={item}>
          <h3>{item}</h3>
          <ul>{rows.map(({ tool, data }) => <li key={tool.id}>
            <Link to={'/tools/' + tool.id} className="ig-row">
              <span className="ig-row-main"><strong>{data[0]}</strong><span>{data[1]}</span><small>{data[4]}</small></span>
              <InstrumentSignature id={tool.id}/>
              <span className="ig-row-action"><small>{data[3]}</small><span>{accessLabel(tool)}</span><ArrowUpRight size={17} aria-hidden="true"/></span>
            </Link>
          </li>)}</ul>
        </section>;
      })}
    </section>
  </div>;
}
