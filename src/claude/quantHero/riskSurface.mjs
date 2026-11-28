import { blackScholesOption } from '../../lib/blackScholes.mjs';

export const riskScenario = Object.freeze({
  strike: 100,
  volatility: 0.2,
  riskFreeRate: 0,
  dividendYield: 0,
  optionType: 'call',
});

const spotSteps = 208;
const timeSteps = 80;
const minMaturity = 2;
const maxMaturity = 96;
const spotSpan = 76;
const extent = (count, callback) => Array.from({ length: count + 1 }, (_, step) => callback(step / count));
const clamp = (value) => Math.min(1, Math.max(0, value));
const blend = (start, end, weight) => start + (end - start) * weight;

function gamma(u, v) {
  return blackScholesOption({
    ...riskScenario,
    spot: riskScenario.strike + (u - 0.5) * spotSpan,
    maturityYears: (minMaturity + (maxMaturity - minMaturity) * v ** 1.42) / 365,
  }).greeks.gamma;
}

export const strikeGamma = gamma(0.5, 0);
let sampledSurface;

function findContours(rows, level) {
  const segments = [];
  for (let j = 0; j < timeSteps; j += 1) {
    for (let i = 0; i < spotSteps; i += 1) {
      const corners = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const crossings = [];
      for (let corner = 0; corner < corners.length; corner += 1) {
        const [x, y] = corners[corner];
        const [nextX, nextY] = corners[(corner + 1) % corners.length];
        const a = rows[y][x];
        const b = rows[nextY][nextX];
        if ((a < level) === (b < level)) continue;
        const weight = (level - a) / (b - a);
        crossings.push([blend(x, nextX, weight) / spotSteps, blend(y, nextY, weight) / timeSteps]);
      }
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        segments.push([crossings[k], crossings[k + 1]]);
      }
    }
  }
  return segments;
}

function surfaceData() {
  if (sampledSurface) return sampledSurface;
  const rows = extent(timeSteps, (v) => extent(spotSteps, (u) => gamma(u, v) / strikeGamma));
  const contours = [.075, .12, .18, .26, .36, .49, .66, .85].map((level) => ({
    level,
    segments: findContours(rows, level),
  }));
  sampledSurface = { rows, contours };
  return sampledSurface;
}

function stroke(ctx, points, color, width) {
  ctx.beginPath();
  ctx.moveTo(...points[0]);
  for (let i = 1; i < points.length; i += 1) ctx.lineTo(...points[i]);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function bloom(ctx, x, y, radius, color, aspect = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, aspect);
  const light = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  ctx.fillStyle = light;
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  ctx.restore();
}

function drawContours(ctx, contours, project, color, onGround = false) {
  for (const { level, segments } of contours) {
    const altitude = onGround ? 0 : level;
    ctx.beginPath();
    for (const [start, end] of segments) {
      ctx.moveTo(...project(...start, altitude));
      ctx.lineTo(...project(...end, altitude));
    }
    ctx.strokeStyle = color(level);
    ctx.lineWidth = onGround ? 1 : 0.65 + level * 0.49;
    ctx.stroke();
  }
}

function drawGround(ctx, width, height, project, contours) {
  const floor = ctx.createLinearGradient(0, 0, 0, height);
  floor.addColorStop(0, '#07090d');
  floor.addColorStop(.49, '#0a101b');
  floor.addColorStop(1, '#0c1320');
  ctx.fillStyle = floor;
  ctx.fillRect(0, 0, width, height);

  bloom(ctx, width * .35, height * .69, width * .38, 'rgba(29,58,91,.29)', .43);
  bloom(ctx, ...project(.5, .18), width * .29, 'rgba(212,13,36,.57)', .53);
  bloom(ctx, ...project(.5, .72), width * .41, 'rgba(172,12,32,.43)', .29);
  bloom(ctx, width * .95, height * .54, width * .24, 'rgba(35,58,95,.39)', .58);

  const gridLight = ctx.createLinearGradient(0, height * .43, width, height * .83);
  gridLight.addColorStop(0, 'rgba(92,136,178,.16)');
  gridLight.addColorStop(.33, 'rgba(93,133,176,.21)');
  gridLight.addColorStop(.67, 'rgba(157,56,88,.25)');
  gridLight.addColorStop(1, 'rgba(93,125,172,.20)');

  for (let i = -23; i <= 42; i += 1) {
    const u = i / 26;
    stroke(ctx, [project(u, -.63), project(u, 1.49)], gridLight, i % 4 === 0 ? 1 : .53);
  }
  for (let j = -8; j <= 28; j += 1) {
    const v = j / 19;
    stroke(ctx, [project(-.85, v), project(1.78, v)], gridLight, j % 4 === 0 ? 1 : .54);
  }

  const shadow = ctx.createLinearGradient(0, height * .31, 0, height * .60);
  shadow.addColorStop(0, '#07090d');
  shadow.addColorStop(1, 'transparent');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, width, height * .60);
  drawContours(ctx, contours.slice(0, 5), project, level => `rgba(255,36,59,${.23 + level * .57})`, true);
}

function faceColor(a, b, c, d, v, u) {
  const value = (a + b + c + d) * .25;
  const dx = (b + c - a - d) * spotSteps * .14;
  const dz = (d + c - a - b) * timeSteps * .18;
  const inverseNormalLength = 1 / Math.hypot(dx, dz, 1);
  const key = clamp((dx * .52 + dz * .39 + .76) * inverseNormalLength);
  const specular = clamp((dx * .69 - dz * .26 + .67) * inverseNormalLength) ** 14;
  const heat = clamp(value / .50) ** .51;
  const energy = heat * (.63 + key * .42 + specular * .23);
  const twilight = .73 + .27 * v;
  const proximity = 1 - Math.abs(u - .5) * 2;
  const red = Math.round(Math.min(255, (8 + heat * 30 + energy * 195 + specular * heat * 24) * twilight));
  const green = Math.round((12 + (1 - heat) * 11 + energy * 14 + specular * heat * 15) * twilight);
  const blue = Math.round((23 + (1 - heat) * 19 + energy * 15 + (1 - proximity) * 8) * twilight);
  return `rgba(${red},${green},${blue},${.54 + heat * .43})`;
}

function drawSurface(ctx, rows, points) {
  for (let j = 0; j < timeSteps; j += 1) {
    for (let i = 0; i < spotSteps; i += 1) {
      const p = points[j][i];
      const q = points[j][i + 1];
      const r = points[j + 1][i + 1];
      const s = points[j + 1][i];
      ctx.beginPath();
      ctx.moveTo(...p);
      ctx.lineTo(...q);
      ctx.lineTo(...r);
      ctx.lineTo(...s);
      ctx.closePath();
      ctx.fillStyle = faceColor(rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i], j / timeSteps, i / spotSteps);
      ctx.fill();
    }
  }
}

function drawWires(ctx, points, width, mobile) {
  for (let j = 0; j <= timeSteps; j += mobile ? 4 : 2) {
    const warmth = (1 - j / timeSteps) * .40;
    const light = ctx.createLinearGradient(0, 0, width, 0);
    light.addColorStop(0, 'rgba(100,151,207,.29)');
    light.addColorStop(.38, 'rgba(234,43,72,.47)');
    light.addColorStop(.69, `rgba(255,57,80,${.44 + warmth})`);
    light.addColorStop(1, 'rgba(137,150,193,.41)');
    stroke(ctx, points[j], light, j === 0 ? .95 : .66);
  }
  for (let i = 0; i <= spotSteps; i += mobile ? 5 : 3) {
    const heat = clamp(1 - Math.abs(i / spotSteps - .5) * 5);
    stroke(ctx, points.map((row) => row[i]), `rgba(${Math.round(100 + 154 * heat)},${Math.round(145 - 99 * heat)},${Math.round(184 - 109 * heat)},${.26 + heat * .36})`, .66);
  }
}

function drawEmission(ctx, width, height, points, tip, base, mobile) {
  const ridge = points.map((row) => row[spotSteps / 2]);
  const warmLight = ctx.createLinearGradient(0, tip[1], 0, height);
  warmLight.addColorStop(0, '#fff1e9');
  warmLight.addColorStop(.16, '#ff6252');
  warmLight.addColorStop(.46, '#ff382e');
  warmLight.addColorStop(.78, 'rgba(255,36,51,.86)');
  warmLight.addColorStop(1, 'rgba(255,50,73,0)');
  const crest = points[0].slice(spotSteps / 2 - 27, spotSteps / 2 + 28);
  const crestLight = ctx.createLinearGradient(tip[0] - width * .10, 0, tip[0] + width * .10, 0);
  crestLight.addColorStop(0, 'rgba(255,37,65,0)');
  crestLight.addColorStop(.34, 'rgba(255,43,66,.83)');
  crestLight.addColorStop(.5, '#fff3e8');
  crestLight.addColorStop(.66, 'rgba(255,58,67,.87)');
  crestLight.addColorStop(1, 'rgba(255,37,65,0)');

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'screen';
  ctx.shadowColor = '#ff1735';
  ctx.shadowBlur = mobile ? 19 : 39;
  stroke(ctx, ridge, 'rgba(246,22,45,.62)', mobile ? 7 : 10);
  stroke(ctx, crest, crestLight, 4.2);
  ctx.shadowBlur = 5;
  for (const offset of [-7, 7]) {
    const filament = points.map((row) => row[spotSteps / 2 + offset]);
    ctx.globalAlpha = .40;
    stroke(ctx, filament, warmLight, .79);
  }
  ctx.globalAlpha = 1;
  stroke(ctx, ridge, warmLight, mobile ? 1.9 : 2.35);
  stroke(ctx, crest, crestLight, 1.1);
  bloom(ctx, ...base, width * .16, 'rgba(248,25,53,.37)', .37);
  bloom(ctx, ...tip, mobile ? 42 : 69, 'rgba(228,12,36,.60)');
  bloom(ctx, ...tip, mobile ? 15 : 24, 'rgba(255,73,74,.84)');
  bloom(ctx, ...tip, 5, '#fff2db');
  ctx.restore();
}

function showGrain(ctx, width, height) {
  const plate = ctx.createImageData(96, 96);
  let seed = 920249;
  for (let i = 0; i < plate.data.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const grain = seed >>> 24;
    plate.data[i] = 175;
    plate.data[i + 1] = 191;
    plate.data[i + 2] = 215;
    plate.data[i + 3] = grain > 182 ? Math.round((grain - 182) * .12) : 0;
  }
  const tile = ctx.canvas.ownerDocument.createElement('canvas');
  tile.width = 96;
  tile.height = 96;
  tile.getContext('2d').putImageData(plate, 0, 0);
  const grainPattern = ctx.createPattern(tile, 'repeat');
  const film = ctx.createLinearGradient(0, 0, 0, height);
  film.addColorStop(0, 'rgba(3,5,9,.31)');
  film.addColorStop(.6, 'rgba(3,5,9,0)');
  film.addColorStop(1, 'rgba(3,5,9,.37)');
  ctx.fillStyle = grainPattern;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = film;
  ctx.fillRect(0, 0, width, height);
}

export function drawRiskSurface(ctx, width, height) {
  const mobile = width < 720;
  const project = (u, v, altitude = 0) => {
    const centeredSpot = u - .5;
    const depth = 1.37 - v * .50 + centeredSpot * .085;
    return [
      width * ((mobile ? .53 : .726) + (centeredSpot * (mobile ? 1.82 : 1.94) - v * (mobile ? .16 : .36)) / depth),
      height * ((mobile ? .63 : .655) + (v * (mobile ? .26 : .34) - centeredSpot * .30 - altitude * (mobile ? .64 : .63)) / depth),
    ];
  };
  const { rows, contours } = surfaceData();
  const points = rows.map((row, j) => row.map((altitude, i) => project(i / spotSteps, j / timeSteps, altitude)));
  const tip = project(.5, 0, 1);
  const base = project(.5, .14);
  ctx.clearRect(0, 0, width, height);
  drawGround(ctx, width, height, project, contours);
  drawSurface(ctx, rows, points);
  drawWires(ctx, points, width, mobile);
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  ctx.shadowColor = 'rgba(247,27,52,.63)';
  ctx.shadowBlur = mobile ? 5 : 9;
  drawContours(ctx, contours, project, (level) => `rgba(255,67,75,${.34 + .47 * level})`);
  ctx.restore();
  drawEmission(ctx, width, height, points, tip, base, mobile);
  showGrain(ctx, width, height);

  return { tip, strike: project(.5, .32) };
}
