import assert from 'node:assert/strict';
import { blackScholesOption } from '../src/lib/blackScholes.mjs';
import { analyzePayoffStrategy } from '../src/lib/payoffStrategy.mjs';
import { attributeOptionPnl, hedgeLedger, simulateHedgePath } from '../src/lib/riskInstruments.mjs';
import { evaluateScientificExpression } from '../src/lib/scientificExpression.mjs';

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, String(actual) + ' ≠ ' + String(expected));
const option = { optionType: 'call', spot: 100, strike: 100, maturityYears: 30 / 365,
  volatility: 0.24, riskFreeRate: 0.03, dividendYield: 0 };
const position = { side: 'short', quantity: 2, multiplier: 100 };
const pathInput = { option, seed: 4821, drift: 0.05, expiryDays: 30 };

const path = await simulateHedgePath(pathInput);
assert.equal(path.points.length, 121);
assert.deepEqual(path, await simulateHedgePath(pathInput));
assert.notEqual(path.analysisId, (await simulateHedgePath({ ...pathInput, seed: 4822 })).analysisId);
const noCost = { option, position, path, costBps: 0 };
const daily = hedgeLedger({ ...noCost, schedule: 'daily' });
const rapid = hedgeLedger({ ...noCost, schedule: 'frequent' });
const unhedged = hedgeLedger({ ...noCost, schedule: 'unhedged' });
const manual = hedgeLedger({ ...noCost, schedule: 'manual', manualSteps: [0, 4, 8] });
assert.deepEqual(daily.rows.map(row => row.spot), rapid.rows.map(row => row.spot));
assert.deepEqual(manual.rows.slice(0, 12), daily.rows.slice(0, 12));
assert.equal(daily.rows[1].trade, 0);
assert.notEqual(rapid.rows[1].trade, 0);
assert.equal(daily.rows.at(-1).shares, 0);
assert.equal(daily.rows.at(-1).optionValue, 0);
close(daily.rows[0].pnl, 0);
close(daily.rows[4].netDelta, 0);
close(unhedged.hedgeError, -200 * (Math.max(0, path.points.at(-1).spot - option.strike)
  - blackScholesOption(option).price * Math.exp(option.riskFreeRate * option.maturityYears)));
const withCost = hedgeLedger({ ...noCost, schedule: 'daily', costBps: 2 });
const accumulatedFees = withCost.rows.reduce((sum, row) =>
  sum + row.fee * Math.exp(option.riskFreeRate * (option.maturityYears - path.points[row.step].timeYears)), 0);
close(daily.hedgeError - withCost.hedgeError, accumulatedFees);
close(withCost.rows.at(-1).pnl, withCost.rows.at(-1).cash);
assert.throws(() => hedgeLedger({ ...noCost, option: { ...option, dividendYield: 0.02 }, schedule: 'daily' }), /non-dividend/);
console.log('PASS · deterministic shared path, hedge schedules, financing, fees, settlement and signed position');

const shocks = { spot: 4, volatilityPoints: 2, ratePoints: 0.25, elapsedDays: 2 };
const attribution = await attributeOptionPnl({ option, position, shocks });
const mark = blackScholesOption({ ...option, spot: 104, volatility: 0.26,
  riskFreeRate: 0.0325, maturityYears: 28 / 365 });
close(attribution.exact, -200 * (mark.price - blackScholesOption(option).price));
close(attribution.approximation + attribution.residual, attribution.exact);
close(attribution.terms.find(row => row.key === 'Vega').value, -200 * blackScholesOption(option).greeks.vega * 2);
const long = await attributeOptionPnl({ option, position: { ...position, side: 'long' }, shocks });
close(long.exact, -attribution.exact);
close(long.residual, -attribution.residual);
assert.notEqual(long.analysisId, attribution.analysisId);
await assert.rejects(() => attributeOptionPnl({ option, position, shocks: { ...shocks, elapsedDays: 31 } }), /Elapsed/);
const zeroShock = await attributeOptionPnl({ option, position, shocks: { spot: 0, volatilityPoints: 0, ratePoints: 0, elapsedDays: 0 } });
close(zeroShock.exact, 0);
close(zeroShock.residual, 0);
console.log('PASS · exact revaluation, unit-aware contributions, signed P&L, residual and expiry validation');

const leg = (id, side) => ({ id, type: 'call', side, strike: 100, quantity: 2, premiumSource: 'model', manualPremium: null });
const book = { spot: 100, volatility: 0.24, timeToMaturity: 30 / 365, riskFreeRate: 0.03,
  dividendYield: 0, currency: 'USD', contractMultiplier: 100, gridPoints: 101 };
const aggregate = await analyzePayoffStrategy({ ...book, legs: [leg('position-1', 'long'), leg('position-2', 'short')] });
for (const [key, value] of Object.entries(aggregate.greeks)) {
  close(value, 0);
  close(Math.abs(aggregate.legs[0].greeks[key]), Math.abs(blackScholesOption(option).greeks[key] * 200));
}
close(aggregate.summary.currentModelValue, 0);
console.log('PASS · homogeneous portfolio cancellation and canonical per-leg Greeks');

for (const [expression, expected] of [['-2^2', -4], ['2^-2', 0.25], ['2^3^2', 512], ['(1+2)*3', 9],
  ['1e-4 × 3', 0.0003], ['N(0)+sqrt(4)', 2.5], ['log(100)+ln(e)', 3], ['φ(0)', 1 / Math.sqrt(2 * Math.PI)]]) {
  close(evaluateScientificExpression(expression), expected);
}
for (const expression of ['1/0', 'sqrt(-1)', 'exp(1000)', '2(1+1)', 'Math.sin(1)', 'foo(1)', 'constructor(1)', '1,2', '('.repeat(26) + '1' + ')'.repeat(26)]) {
  assert.throws(() => evaluateScientificExpression(expression));
}
console.log('PASS · scientific arithmetic, functions, domains, syntax bounds and explicit whitelist');
