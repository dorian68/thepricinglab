/**
 * Illustrative 30-day implied-volatility smile at one fixed maturity.
 * k = ln(K/F), sigma(k) = 0.19 - 0.12 k + 0.72 k^2.
 * The derivative at forward ATM is -0.12; the minimum is at k = 1/12.
 * The separate seeded OHLC series uses a unitless price scale and observation
 * indices. Its canvas projection supplies the background candle composition.
 */
export const MARKET_SMILE_SCENARIO = Object.freeze({
  sourceKind: 'illustrative_assumptions',
  maturityDays: 30,
  maturityYears: 30 / 365,
  coordinate: 'k = ln(K/F)',
  forward: 100,
  logMoneynessMin: -0.65,
  logMoneynessMax: 0.8,
  atmVolatility: 0.19,
  linearSkew: -0.12,
  quadraticCurvature: 0.72,
  candleSourceKind: 'seeded_simulation',
  candleCoordinate: 'observation_index',
  candleUnit: 'relative_price',
});

export function marketSmileVol(logMoneyness) {
  if (!Number.isFinite(logMoneyness)) throw new TypeError('Log-moneyness must be finite.');
  return MARKET_SMILE_SCENARIO.atmVolatility
    + MARKET_SMILE_SCENARIO.linearSkew * logMoneyness
    + MARKET_SMILE_SCENARIO.quadraticCurvature * logMoneyness ** 2;
}

export const MARKET_SMILE_ATM_VOL = marketSmileVol(0);

function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const minimumK = -MARKET_SMILE_SCENARIO.linearSkew / (2 * MARKET_SMILE_SCENARIO.quadraticCurvature);
const minimumVol = marketSmileVol(minimumK);
const highestVol = Math.max(
  marketSmileVol(MARKET_SMILE_SCENARIO.logMoneynessMin),
  marketSmileVol(MARKET_SMILE_SCENARIO.logMoneynessMax),
);

const smilePoints = Array.from({ length: 321 }, (_, index) => {
  const fraction = index / 320;
  const logMoneyness = MARKET_SMILE_SCENARIO.logMoneynessMin
    + fraction * (MARKET_SMILE_SCENARIO.logMoneynessMax - MARKET_SMILE_SCENARIO.logMoneynessMin);
  const impliedVolatility = marketSmileVol(logMoneyness);
  return Object.freeze({
    fraction,
    logMoneyness,
    strike: MARKET_SMILE_SCENARIO.forward * Math.exp(logMoneyness),
    impliedVolatility,
    totalVariance: impliedVolatility ** 2 * MARKET_SMILE_SCENARIO.maturityYears,
  });
});

// This independent relative-price path supplies direction changes and OHLC
// bodies. It has no moneyness, implied-volatility or calendar-date coordinate.
const candleAnchors = [112, 106, 101, 94, 91, 82, 85, 76, 77, 72, 69, 71, 72, 74, 80, 81, 84, 91, 94, 101, 109, 117];
const candleRandom = seededRandom(0x51c4e92b);
let previousClose = candleAnchors[0];
const candles = Array.from({ length: 94 }, (_, index) => {
  const fraction = index / 93;
  const anchorPosition = fraction * (candleAnchors.length - 1);
  const anchorIndex = Math.min(candleAnchors.length - 2, Math.floor(anchorPosition));
  const weight = anchorPosition - anchorIndex;
  const trend = candleAnchors[anchorIndex] * (1 - weight) + candleAnchors[anchorIndex + 1] * weight;
  const open = previousClose + (candleRandom() - 0.5) * 0.9;
  const close = trend + (candleRandom() - 0.5) * 5.1;
  const high = Math.max(open, close) + 0.5 + candleRandom() * 1.65;
  const low = Math.min(open, close) - 0.5 - candleRandom() * 1.65;
  previousClose = close;
  return Object.freeze({ index, fraction, open, high, low, close });
});

/** The immutable data snapshot consumed directly by the canvas renderer. */
export const MARKET_SMILE_DATA = Object.freeze({
  schemaVersion: 'tpl.hero.market-smile.v1',
  scenario: MARKET_SMILE_SCENARIO,
  points: Object.freeze(smilePoints),
  candles: Object.freeze(candles),
  minimum: Object.freeze({ logMoneyness: minimumK, impliedVolatility: minimumVol }),
});

function trace(ctx, points) {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point[0], point[1]);
    else ctx.lineTo(point[0], point[1]);
  });
}

function createRasterLayer(ctx, width, height, scale) {
  const canvas = typeof globalThis.OffscreenCanvas === 'function'
    ? new globalThis.OffscreenCanvas(Math.ceil(width * scale), Math.ceil(height * scale))
    : ctx.canvas?.ownerDocument?.createElement('canvas');
  if (!canvas) return null;
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  return { canvas, context, width, height, scale };
}

let foregroundRaster;
let bloomRaster;

function paintCandle(ctx, candle, x, projectPrice, bodyWidth, opacity) {
  const rising = candle.close >= candle.open;
  const top = Math.min(projectPrice(candle.open), projectPrice(candle.close));
  const bottom = Math.max(projectPrice(candle.open), projectPrice(candle.close));
  ctx.globalAlpha = opacity;
  ctx.strokeStyle = rising ? '#d7d5d4' : '#e92b50';
  ctx.lineWidth = Math.max(0.65, Math.min(1.25, bodyWidth * 0.13));
  ctx.beginPath();
  ctx.moveTo(x, projectPrice(candle.high));
  ctx.lineTo(x, projectPrice(candle.low));
  ctx.stroke();
  const material = ctx.createLinearGradient(x - bodyWidth / 2, top, x + bodyWidth / 2, bottom);
  material.addColorStop(0, rising ? '#f5eeea' : '#ff3b5b');
  material.addColorStop(0.44, rising ? '#e2ddd9' : '#f22248');
  material.addColorStop(1, rising ? '#c5c5c7' : '#b90e35');
  ctx.fillStyle = material;
  const bodyHeight = Math.max(1.5, bottom - top);
  ctx.fillRect(x - bodyWidth / 2, top, bodyWidth, bodyHeight);
  if (bodyWidth > 5 && bodyHeight > 5) {
    ctx.fillStyle = rising ? 'rgba(255, 250, 242, 0.35)' : 'rgba(255, 143, 151, 0.3)';
    ctx.fillRect(x - bodyWidth / 2, top, Math.min(0.85, bodyWidth * 0.09), bodyHeight);
  }
}

function paintForeground(ctx, width, height) {
  if (foregroundRaster?.width === width && foregroundRaster.height === height) {
    ctx.drawImage(foregroundRaster.canvas, 0, 0, width, height);
    return;
  }
  const layer = createRasterLayer(ctx, width, height, 0.25);
  if (!layer) return;
  const target = layer.context;
  for (let index = 0; index < 15; index += 1) {
    const fraction = index / 14;
    const candle = MARKET_SMILE_DATA.candles[index];
    const x = -12 + fraction * width * 0.25;
    const center = height * (0.82 + 0.27 * fraction);
    const average = (candle.open + candle.close) / 2;
    paintCandle(target, candle, x, (value) => center - (value - average) * height * 0.017, width * 0.019, 0.23 * (1 - fraction * 0.6));
  }
  for (let index = 0; index < 11; index += 1) {
    const fraction = index / 10;
    const candle = MARKET_SMILE_DATA.candles[MARKET_SMILE_DATA.candles.length - 11 + index];
    const x = width * (0.83 + fraction * 0.18);
    const center = height * (1.07 - 0.29 * fraction);
    const average = (candle.open + candle.close) / 2;
    paintCandle(target, candle, x, (value) => center - (value - average) * height * 0.015, width * 0.019, 0.1 + fraction * 0.14);
  }
  foregroundRaster = layer;
  ctx.drawImage(layer.canvas, 0, 0, width, height);
}

function paintOpticalField(ctx, projected, width, height, mobile) {
  const lightWidth = mobile ? 23 : Math.min(58, height * 0.075);
  const normals = projected.map((point, index) => {
    const previous = projected[Math.max(0, index - 1)];
    const next = projected[Math.min(projected.length - 1, index + 1)];
    const dx = next[0] - previous[0];
    const dy = next[1] - previous[1];
    const length = Math.hypot(dx, dy);
    return [-dy / length, dx / length];
  });
  const offsetPath = (distance, phase = 0) => projected.map(([x, y], index) => {
    const fraction = index / (projected.length - 1);
    const drift = phase * Math.sin(fraction * 17 + phase) * Math.sin(fraction * Math.PI);
    const normal = normals[index];
    return [x + normal[0] * (distance + drift), y + normal[1] * (distance + drift)];
  });

  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Light falls off along curve normals. The wider underside scatters into
  // the candles while the upper half preserves the dark space around copy.
  if (bloomRaster?.width !== width || bloomRaster?.height !== height) {
    bloomRaster = createRasterLayer(ctx, width, height, 0.25);
    if (bloomRaster) {
      const target = bloomRaster.context;
      target.lineCap = 'round';
      target.lineJoin = 'round';
      for (const layer of [
        { width: lightWidth * 2.8, blur: lightWidth * 0.6, alpha: 0.04 },
        { width: lightWidth * 1.2, blur: lightWidth * 0.38, alpha: 0.075 },
      ]) {
        target.filter = `blur(${layer.blur * bloomRaster.scale}px)`;
        target.lineWidth = layer.width;
        target.strokeStyle = `rgba(220, 11, 45, ${layer.alpha})`;
        trace(target, offsetPath(lightWidth * 0.3));
        target.stroke();
      }
      target.filter = 'none';
    }
  }
  if (bloomRaster) ctx.drawImage(bloomRaster.canvas, 0, 0, width, height);

  for (let band = -10; band <= 46; band += 1) {
    const distance = band / 28 * lightWidth;
    const spread = distance < 0 ? lightWidth * 0.24 : lightWidth * 0.7;
    const intensity = Math.exp(-Math.pow(Math.abs(distance) / spread, 1.42));
    const light = ctx.createLinearGradient(0, 0, width, 0);
    light.addColorStop(0, `rgba(230, 14, 52, ${intensity * 0.09})`);
    light.addColorStop(0.46, `rgba(255, 67, 73, ${intensity * 0.18})`);
    light.addColorStop(0.7, `rgba(255, 38, 62, ${intensity * 0.16})`);
    light.addColorStop(1, `rgba(230, 12, 50, ${intensity * 0.095})`);
    ctx.strokeStyle = light;
    ctx.lineWidth = lightWidth / 22;
    trace(ctx, offsetPath(distance));
    ctx.stroke();
  }

  for (let strand = 0; strand < 13; strand += 1) {
    const distance = 1.4 + strand * lightWidth * 0.069;
    const alpha = Math.exp(-strand * 0.22) * 0.11;
    const filament = ctx.createLinearGradient(0, 0, width, 0);
    filament.addColorStop(0, `rgba(255, 29, 69, ${alpha * 0.45})`);
    filament.addColorStop(0.45, `rgba(255, 113, 105, ${alpha})`);
    filament.addColorStop(0.75, `rgba(255, 58, 78, ${alpha * 0.85})`);
    filament.addColorStop(1, `rgba(255, 24, 64, ${alpha * 0.35})`);
    ctx.strokeStyle = filament;
    ctx.lineWidth = 0.45 + strand * 0.018;
    trace(ctx, offsetPath(distance, 0.65 + strand * 0.16));
    ctx.stroke();
  }

  const textureRandom = seededRandom(0xa926be31);
  const grainCount = Math.round(Math.min(16000, width * height / 85));
  for (let index = 0; index < grainCount; index += 1) {
    const fraction = textureRandom();
    const position = fraction * (projected.length - 1);
    const sample = Math.min(projected.length - 2, Math.floor(position));
    const mix = position - sample;
    const point = [
      projected[sample][0] * (1 - mix) + projected[sample + 1][0] * mix,
      projected[sample][1] * (1 - mix) + projected[sample + 1][1] * mix,
    ];
    const normal = normals[sample];
    const distance = textureRandom() ** 1.6 * lightWidth * 1.8 - lightWidth * 0.06;
    const falloff = Math.exp(-Math.max(0, distance) / (lightWidth * 0.6));
    const radius = 0.28 + textureRandom() * 0.56;
    ctx.fillStyle = `rgba(255, ${Math.round(36 + textureRandom() * 49)}, 79, ${falloff * (0.055 + textureRandom() * 0.13)})`;
    ctx.fillRect(point[0] + normal[0] * distance, point[1] + normal[1] * distance, radius, radius);
  }

  const scarlet = ctx.createLinearGradient(0, 0, width, 0);
  scarlet.addColorStop(0, '#ed153f');
  scarlet.addColorStop(0.32, '#ff2c49');
  scarlet.addColorStop(0.51, '#ff5b55');
  scarlet.addColorStop(0.72, '#ff4159');
  scarlet.addColorStop(1, '#e9143e');
  ctx.shadowColor = '#ff163f';
  ctx.shadowBlur = mobile ? 5 : 9;
  ctx.strokeStyle = scarlet;
  ctx.lineWidth = mobile ? 1.65 : 2.1;
  trace(ctx, projected);
  ctx.stroke();

  const ivory = ctx.createLinearGradient(0, 0, width, 0);
  ivory.addColorStop(0, 'rgba(255, 181, 180, 0.2)');
  ivory.addColorStop(0.35, 'rgba(255, 214, 194, 0.45)');
  ivory.addColorStop(0.51, 'rgba(255, 241, 212, 0.58)');
  ivory.addColorStop(0.75, 'rgba(255, 205, 186, 0.38)');
  ivory.addColorStop(1, 'rgba(255, 171, 173, 0.18)');
  ctx.shadowBlur = 0;
  ctx.strokeStyle = ivory;
  ctx.lineWidth = 0.5;
  trace(ctx, offsetPath(-0.48));
  ctx.stroke();
  ctx.restore();
}

export function drawMarketSmile(ctx, width, height) {
  const mobile = width < 900;
  const troughY = height * (mobile ? 0.78 : 0.86);
  const upperY = height * (mobile ? 0.43 : 0.025);
  const volatilityScale = (troughY - upperY) / (highestVol - minimumVol);
  const project = (fraction, volatility) => [
    fraction * width,
    troughY - (volatility - minimumVol) * volatilityScale,
  ];
  const pointAt = (fraction) => {
    const k = MARKET_SMILE_SCENARIO.logMoneynessMin
      + fraction * (MARKET_SMILE_SCENARIO.logMoneynessMax - MARKET_SMILE_SCENARIO.logMoneynessMin);
    return project(fraction, marketSmileVol(k));
  };
  const projected = MARKET_SMILE_DATA.points.map((point) => project(point.fraction, point.impliedVolatility));

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.fillStyle = '#07090d';
  ctx.fillRect(0, 0, width, height);

  const atmosphere = ctx.createRadialGradient(width * 0.52, height * 0.92, 0, width * 0.52, height * 0.85, width * 0.67);
  atmosphere.addColorStop(0, 'rgba(46, 17, 29, 0.17)');
  atmosphere.addColorStop(0.55, 'rgba(18, 25, 35, 0.12)');
  atmosphere.addColorStop(1, 'rgba(7, 9, 13, 0)');
  ctx.fillStyle = atmosphere;
  ctx.fillRect(0, 0, width, height);

  const priceFloor = height * (mobile ? 0.86 : 0.90);
  const priceHeight = height * (mobile ? 0.31 : 0.55);
  const projectPrice = (relativePrice) => priceFloor - (relativePrice - 68) / 55 * priceHeight;
  for (const candle of MARKET_SMILE_DATA.candles) {
    if (mobile && candle.index % 2 === 1 && candle.index !== MARKET_SMILE_DATA.candles.length - 1) continue;
    const depth = Math.abs(candle.fraction - 0.5) * 2;
    const stepWidth = width / (mobile ? 47 : 94);
    const bodyWidth = Math.min(mobile ? 6.8 : 14, stepWidth * (0.2 + 0.61 * depth));
    const opacity = 0.035 + Math.pow(depth, 0.75) * 0.9;
    const centerPrice = (candle.open + candle.close) / 2;
    const centerY = projectPrice(centerPrice);
    const focalScale = 0.32 + Math.pow(depth, 0.75) * 0.68;
    paintCandle(ctx, candle, candle.fraction * width,
      (value) => centerY + (projectPrice(value) - centerY) * focalScale,
      bodyWidth, opacity);
  }
  ctx.globalAlpha = 1;
  if (!mobile) paintForeground(ctx, width, height);

  paintOpticalField(ctx, projected, width, height, mobile);
  ctx.restore();

  const minimumFraction = (minimumK - MARKET_SMILE_SCENARIO.logMoneynessMin)
    / (MARKET_SMILE_SCENARIO.logMoneynessMax - MARKET_SMILE_SCENARIO.logMoneynessMin);
  return {
    impliedVol: pointAt(0.07),
    skew: pointAt(0.915),
    trough: project(minimumFraction, minimumVol),
  };
}
