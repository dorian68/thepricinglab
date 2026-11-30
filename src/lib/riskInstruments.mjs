import { BLACK_SCHOLES_CONTRACT, blackScholesOption } from './blackScholes.mjs';
import { analyzeMonteCarlo, MONTE_CARLO_CONTRACT } from './monteCarlo.mjs';

export const RISK_INSTRUMENTS_VERSION = '1.0.0';

function bounded(value, label, min, max) {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(label + ' must be between ' + min + ' and ' + max + '.');
  }
  return value;
}

function positionUnits({ side, quantity, multiplier }) {
  if (!['long', 'short'].includes(side)) throw new Error('Select a long or short position.');
  if (!Number.isSafeInteger(quantity)) throw new Error('Contracts must be a whole number.');
  return (side === 'long' ? 1 : -1) * bounded(quantity, 'Contracts', 1, 1000000)
    * bounded(multiplier, 'Contract multiplier', 0.000001, 1000000);
}

async function analysisKey(contract, input) {
  const content = new TextEncoder().encode(JSON.stringify([contract, RISK_INSTRUMENTS_VERSION, input]));
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', content));
  return Array.from(digest, value => value.toString(16).padStart(2, '0')).join('');
}

export async function attributeOptionPnl({ option, position, shocks }) {
  const units = positionUnits(position);
  const base = blackScholesOption(option);
  const { spot, volatilityPoints, ratePoints, elapsedDays } = shocks;
  const timePassed = bounded(elapsedDays, 'Elapsed calendar days', 0, option.maturityYears * 365);
  const next = {
    ...option,
    spot: option.spot + spot,
    volatility: option.volatility + volatilityPoints / 100,
    riskFreeRate: option.riskFreeRate + ratePoints / 100,
    maturityYears: Math.max(0, option.maturityYears - timePassed / 365),
  };
  const shocked = blackScholesOption(next);
  const terms = [
    { key: 'Delta', formula: 'Δ × ΔS', value: units * base.greeks.delta * spot },
    { key: 'Gamma', formula: '½ Γ × (ΔS)²', value: units * 0.5 * base.greeks.gamma * spot ** 2 },
    { key: 'Vega', formula: 'Vega × Δσ (pp)', value: units * base.greeks.vega * volatilityPoints },
    { key: 'Theta', formula: 'Theta × elapsed calendar days', value: units * base.greeks.theta * timePassed },
    { key: 'Rho', formula: 'Rho × Δr (pp)', value: units * base.greeks.rho * ratePoints },
  ];
  const initialValue = units * base.price;
  const finalValue = units * shocked.price;
  const exact = finalValue - initialValue;
  const approximation = terms.reduce((sum, term) => sum + term.value, 0);
  const input = {
    option: [option.optionType, option.spot, option.strike, option.maturityYears, option.volatility, option.riskFreeRate, option.dividendYield ?? 0],
    position: [position.side, position.quantity, position.multiplier],
    shocks: [spot, volatilityPoints, ratePoints, timePassed],
  };
  return {
    version: RISK_INSTRUMENTS_VERSION, source: BLACK_SCHOLES_CONTRACT.engineVersion,
    analysisId: await analysisKey('tpl.pnl-attribution.v1', input), option, position, shocks,
    initialValue, finalValue, exact, approximation, residual: exact - approximation, terms,
    limit: base.limit, shockedLimit: shocked.limit,
  };
}

export async function simulateHedgePath({ option, seed, drift, expiryDays }) {
  if (!Number.isInteger(expiryDays)) throw new Error('Expiry must be a whole number of days.');
  bounded(expiryDays, 'Expiry', 1, 90);
  const run = await analyzeMonteCarlo({
    schemaVersion: MONTE_CARLO_CONTRACT.inputSchemaVersion, mode: 'risk_physical',
    spot: option.spot, volatility: option.volatility, maturityYears: expiryDays / 365,
    physicalDrift: drift, currency: 'USD', dayCount: 'ACT/365F', confidence: 0.95,
    paths: MONTE_CARLO_CONTRACT.limits.minPaths, timeSteps: expiryDays * 4, seed,
    method: 'none', samplePaths: 1, histogramBins: 10, position: 'long', quantity: 1, contractMultiplier: 1,
  });
  return { points: run.samplePaths[0].points, seed, drift, expiryDays, analysisId: run.analysisId, engineVersion: run.engineVersion };
}

export function hedgeLedger({ option, position, path, costBps, schedule, manualSteps = [] }) {
  if (!['unhedged', 'daily', 'frequent', 'manual'].includes(schedule)) throw new Error('Select a hedge schedule.');
  if (option.dividendYield) throw new Error('The hedge ledger assumes a non-dividend-paying stock.');
  const units = positionUnits(position);
  const feeRate = bounded(costBps, 'Trading cost (bps)', 0, 1000) / 10000;
  const terminal = path.points.length - 1;
  const manual = new Set(manualSteps);
  const maturity = path.expiryDays / 365;
  let shares = 0;
  let cash = 0;
  let totalFees = 0;
  const rows = path.points.map(({ timeYears, spot }, step) => {
    const expires = step === terminal;
    const mark = blackScholesOption({ ...option, spot, maturityYears: expires ? 0 : maturity - timeYears });
    const optionValue = units * mark.price;
    const optionDelta = expires ? 0 : units * mark.greeks.delta;
    const rebalance = schedule === 'frequent' || (schedule === 'daily' && step % 4 === 0)
      || (schedule === 'manual' && manual.has(step));
    if (step === 0) cash = -optionValue;
    else cash *= Math.exp(option.riskFreeRate * (timeYears - path.points[step - 1].timeYears));
    const target = expires ? 0 : rebalance ? -optionDelta : shares;
    const trade = target - shares;
    const fee = Math.abs(trade) * spot * feeRate;
    shares = target;
    totalFees += fee;
    cash -= trade * spot + fee;
    if (expires) cash += optionValue;
    const markedOption = expires ? 0 : optionValue;
    return {
      step, day: timeYears * 365, spot, optionValue: markedOption, optionSettlement: expires ? optionValue : 0,
      optionDelta, shares, netDelta: optionDelta + shares, trade, fee, totalFees, cash,
      pnl: cash + shares * spot + markedOption,
    };
  });
  return { version: RISK_INSTRUMENTS_VERSION, optionEngineVersion: BLACK_SCHOLES_CONTRACT.engineVersion,
    schedule, rows, hedgeError: rows.at(-1).pnl, totalFees };
}
