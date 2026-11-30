import React, { useState } from 'react';
import CourseMarkdown from './CourseMarkdown';

const DOMAIN_NAMES = {
  'equity-derivatives': 'Derivatives & hedging',
  rates: 'Rates & fixed income',
  'market-risk': 'Risk & probability',
  methods: 'Quantitative methods',
};
const OPTIONS = 'S: spot and K: strike in quote currency per share. T: years. σ: annual volatility. r, q: continuously compounded annual rates. N and φ: standard normal CDF and density.';
const FORMULAS = {
  'equity-derivatives': [
    ['European Black–Scholes–Merton', [
      'd_1=\\frac{\\ln(S/K)+(r-q+\\sigma^2/2)T}{\\sigma\\sqrt{T}},\\quad d_2=d_1-\\sigma\\sqrt T',
      'C=Se^{-qT}N(d_1)-Ke^{-rT}N(d_2)',
      'P=Ke^{-rT}N(-d_2)-Se^{-qT}N(-d_1)',
    ], OPTIONS, 'European vanilla options with constant rates and volatility. The closed form in d₁ and d₂ assumes T > 0 and σ > 0.'],
    ['Delta and Gamma', [
      '\\Delta_C=e^{-qT}N(d_1),\\quad \\Delta_P=e^{-qT}(N(d_1)-1)',
      '\\Gamma=\\frac{e^{-qT}\\varphi(d_1)}{S\\sigma\\sqrt{T}}',
    ], OPTIONS + ' Delta is price change per one spot unit. Gamma is Delta change per one spot unit.', 'Local sensitivities in the European Black–Scholes model, with positive maturity and volatility.'],
    ['Vega, daily Theta and Rho', [
      'V_{1pp}=\\frac{Se^{-qT}\\varphi(d_1)\\sqrt{T}}{100}',
      '\\Theta_{C,\\mathrm{day}}=\\frac{-Se^{-qT}\\varphi(d_1)\\sigma/(2\\sqrt T)-rKe^{-rT}N(d_2)+qSe^{-qT}N(d_1)}{365}',
      '\\Theta_{P,\\mathrm{day}}=\\frac{-Se^{-qT}\\varphi(d_1)\\sigma/(2\\sqrt T)+rKe^{-rT}N(-d_2)-qSe^{-qT}N(-d_1)}{365}',
      'R_{C,1pp}=\\frac{KTe^{-rT}N(d_2)}{100},\\quad R_{P,1pp}=-\\frac{KTe^{-rT}N(-d_2)}{100}',
    ], OPTIONS + ' Vega and Rho are per +1 percentage point. Theta is per elapsed calendar day on ACT/365F.', 'Sensitivities are local to the current assumptions. Reprice the position for exact finite-shock P&L.'],
    ['Put–call parity, forwards and stock hedge', [
      'C-P=Se^{-qT}-Ke^{-rT}', 'F=Se^{(r-q)T}', 'n_{\\mathrm{stock}}=-n\\,m\\,\\Delta',
    ], OPTIONS + ' n: signed contracts (short is negative), m: shares per contract. F is the forward price in quote currency.', 'Parity compares European options with identical exercise terms. The hedge is instantaneously Delta-neutral under the chosen model.'],
  ],
  rates: [
    ['Zero-coupon present value', ['PV=\\frac{N}{(1+y)^T}'], 'N: redemption in quote currency. y: annual effective yield as a decimal. T: years.', 'A single redemption with annual effective compounding. Requires y > −1.'],
    ['Yield inversion', ['y=\\left(\\frac{N}{PV}\\right)^{1/T}-1'], 'N and PV are redemption and price in the same currency. T is years. The formula returns decimal annual yield.', 'A single redemption with N > 0, PV > 0 and T > 0.'],
    ['Modified duration and convexity', [
      '\\frac{\\partial PV}{\\partial y}=-\\frac{TN}{(1+y)^{T+1}}',
      'D_\\mathrm{mod}=-\\frac{1}{PV}\\frac{\\partial PV}{\\partial y}=\\frac{T}{1+y}',
      '\\mathcal{C}=\\frac{1}{PV}\\frac{\\partial^2 PV}{\\partial y^2}=\\frac{T(T+1)}{(1+y)^2}',
    ], 'N: redemption. T: years. y: annual effective decimal yield, so a +1 percentage point change is Δy = 0.01.', 'These simplified expressions apply to zero-coupon cash flows under annual effective compounding.'],
  ],
  'market-risk': [
    ['Signed risk contributions', ['x=E_1\\sigma_1,\\qquad y=E_2\\sigma_2'], 'E₁, E₂ are signed currency exposures. Volatilities σ₁, σ₂ are fractions over the same horizon. x and y are in the exposure currency.', 'Linear exposures on a common horizon and in compatible units.'],
    ['Delta-normal VaR and Expected Shortfall', [
      '\\sigma_L=\\sqrt{x^2+y^2+2\\rho xy}', 'z_\\alpha=N^{-1}(\\alpha),\\quad \\mathrm{VaR}_\\alpha=z_\\alpha\\sigma_L',
      '\\mathrm{ES}_\\alpha=\\frac{\\varphi(z_\\alpha)}{1-\\alpha}\\sigma_L',
    ], 'ρ: correlation in [−1, 1]. α: confidence as a fraction. σL, VaR and ES share the loss currency.', 'Zero-mean, linear, jointly normal loss over the declared horizon. ES is the conditional tail mean for this continuous model.'],
    ['Standard normal CDF and density', ['\\varphi(z)=\\frac{e^{-z^2/2}}{\\sqrt{2\\pi}}', 'N(z)=\\int_{-\\infty}^{z}\\varphi(u)\\,du'], 'z is a dimensionless standard normal score. N(z) is a cumulative probability.', 'Use N or φ in the scientific calculator. The standard normal has mean zero and variance one.'],
  ],
  methods: [
    ['Monte Carlo option price and standard error', [
      'X_i=e^{-rT}H_i,\\quad \\widehat V=\\frac{1}{n}\\sum_{i=1}^{n}X_i',
      '\\widehat{\\mathrm{SE}}=\\frac{\\sqrt{\\sum_{i=1}^{n}(X_i-\\widehat V)^2/(n-1)}}{\\sqrt{n}}',
    ], 'Hᵢ: simulated payoff. r: continuous annual rate. T: years. Xᵢ, V and standard error are in payoff currency.', 'Independent draws under the risk-neutral measure with n > 1 and finite variance. For antithetic sampling use independent pair means.'],
  ],
};

export default function DeskFormulaLibrary({ desk }) {
  const [domain, setDomain] = useState(desk);
  const [query, setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const entries = Object.entries(FORMULAS).filter(([key]) => domain === 'all' || domain === key)
    .map(([key, formulas]) => [key, formulas.filter(([title, , variables, notes]) =>
      [title, variables, notes, DOMAIN_NAMES[key]].join(' ').toLowerCase().includes(term))]);
  return <div className="idt-formulas">
    <div className="idt-formula-filters">
      <label>Domain<select value={domain} onChange={event => setDomain(event.target.value)}>
        <option value="all">All domains</option>
        {Object.entries(DOMAIN_NAMES).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label>Find a formula<input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="e.g. duration"/></label>
    </div>
    {entries.every(([, formulas]) => formulas.length === 0) && <p role="status">No formula matches this search.</p>}
    {entries.flatMap(([key, formulas]) => formulas.map(([title, expressions, variables, assumptions]) =>
      <section key={title}>
        <div className="idt-formula-domain">{DOMAIN_NAMES[key]}</div><h3>{title}</h3>
        <div className="idt-formula-expression" tabIndex={0} role="region" aria-label={title + ' equation'}>
          <CourseMarkdown>{expressions.map(expression => '$$\n' + expression + '\n$$').join('\n\n')}</CourseMarkdown>
        </div>
        <p><strong>Variables &amp; units</strong> {variables}</p>
        <p><strong>Application</strong> {assumptions}</p>
      </section>))}
  </div>;
}
