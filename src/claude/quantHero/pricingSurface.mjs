import { blackScholesOption } from '../../lib/blackScholes.mjs';

export const pricingScenario = Object.freeze({
  spot: 100, strike: 105, volatility: 0.2, maturityYears: 30 / 365,
  riskFreeRate: 0, dividendYield: 0, optionType: 'call',
});

const minSpot = 80;
const maxSpot = 127;
const minVol = .08;
const maxVol = .64;
const price = (spot, volatility) => blackScholesOption({
  ...pricingScenario, spot, volatility,
}).price;
export const callPrice = price(pricingScenario.spot, pricingScenario.volatility);
const maxPrice = price(maxSpot, maxVol);
const count = 34;
const spots = Array.from({ length: count + 1 }, (_, i) => minSpot + (maxSpot - minSpot) * i / count);
const vols = Array.from({ length: 24 }, (_, i) => minVol + (maxVol - minVol) * i / 23);
const rows = vols.map(vol => spots.map(spot => price(spot, vol)));
const slice = spots.map(spot => price(spot, pricingScenario.volatility));

function stroke(context, points, color, width = 1) {
  context.beginPath();
  context.moveTo(...points[0]);
  points.slice(1).forEach(point => context.lineTo(...point));
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
}

export function drawPricingSurface(context, width, height) {
  const project = (spot, vol, value) => {
    const u = (spot - minSpot) / (maxSpot - minSpot);
    const v = (vol - minVol) / (maxVol - minVol);
    return [
      width * (.111 + .69 * u + .124 * v),
      height * (.68 + .15 * u - .32 * v - .53 * value / maxPrice),
    ];
  };

  context.clearRect(0, 0, width, height);
  const origin = project(minSpot, minVol, 0);
  const baseColor = '#596d875c';
  const axis = '#8192a6a1';
  const text = (label, x, y, align = 'center') => {
    context.font = `500 ${Math.min(13, Math.max(8, width * .016))}px JetBrains Mono, monospace`;
    context.textAlign = align;
    context.fillStyle = '#aab7cc';
    context.fillText(label, x, y);
  };

  for (const spot of [80, 90, 100, 110, 120, 127]) {
    stroke(context, [project(spot, minVol, 0), project(spot, maxVol, 0)], baseColor);
    if (spot !== maxSpot) {
      const [x, y] = project(spot, minVol, 0);
      text(String(spot), x, y + 18);
    }
  }
  for (const vol of [.08, .20, .32, .44, .56, .64]) {
    stroke(context, [project(minSpot, vol, 0), project(maxSpot, vol, 0)], baseColor);
    if (vol !== minVol) {
      const [x, y] = project(maxSpot, vol, 0);
      text(`${Math.round(vol * 100)}%`, x + 5, y + 3, 'left');
    }
  }
  stroke(context, [project(minSpot, minVol, maxPrice), origin, project(maxSpot, minVol, 0), project(maxSpot, maxVol, 0)], axis);
  for (const value of [0, 5, 10, 15, 20]) {
    const [x, y] = project(minSpot, minVol, value);
    stroke(context, [[x - 4, y], [x + 4, y]], axis);
    text(String(value), x - 8, y + 3, 'right');
  }
  const [sx, sy] = project(110, minVol, 0);
  text('SPOT S', sx, sy + 38);
  const [vx, vy] = project(maxSpot, maxVol, 0);
  text('VOL σ', vx + 6, vy - 14, 'right');
  text('CALL PRICE', origin[0], project(minSpot, minVol, maxPrice)[1] - 10, 'left');

  const band = spots.map((spot, i) => project(spot, pricingScenario.volatility, slice[i]));
  const flat = spots.map(spot => project(spot, pricingScenario.volatility, 0));
  const tint = context.createLinearGradient(0, height * .35, 0, height * .82);
  tint.addColorStop(0, '#ff365484');
  tint.addColorStop(1, '#ff365408');
  context.beginPath();
  context.moveTo(...band[0]);
  band.slice(1).forEach(point => context.lineTo(...point));
  flat.slice().reverse().forEach(point => context.lineTo(...point));
  context.closePath();
  context.fillStyle = tint;
  context.fill();
  stroke(context, flat, '#ff577d60');

  for (let j = rows.length - 2; j >= 0; j -= 1) {
    for (let i = 0; i < count; i += 1) {
      const points = [
        project(spots[i], vols[j], rows[j][i]),
        project(spots[i + 1], vols[j], rows[j][i + 1]),
        project(spots[i + 1], vols[j + 1], rows[j + 1][i + 1]),
        project(spots[i], vols[j + 1], rows[j + 1][i]),
      ];
      const depth = (i / count + j / rows.length) / 2;
      context.beginPath();
      context.moveTo(...points[0]);
      points.slice(1).forEach(point => context.lineTo(...point));
      context.closePath();
      context.fillStyle = `rgba(${16 + depth * 23},${29 + depth * 32},${45 + depth * 44},.46)`;
      context.fill();
      context.lineWidth = j % 3 === 0 ? .8 : .5;
      context.strokeStyle = j % 3 === 0 ? '#90b0cf70' : '#7995b339';
      context.stroke();
    }
  }

  context.save();
  context.shadowColor = '#ff3654';
  context.shadowBlur = 13;
  stroke(context, band, '#ff6281', 2.2);
  context.restore();

  const point = project(pricingScenario.spot, pricingScenario.volatility, callPrice);
  const base = project(pricingScenario.spot, pricingScenario.volatility, 0);
  context.setLineDash([3, 4]);
  stroke(context, [point, base], '#ffd0dcbb');
  context.setLineDash([]);
  return { point };
}
