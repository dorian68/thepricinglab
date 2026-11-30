import { useEffect, useRef } from 'react';
import { normPdf } from '../lib/blackScholes.mjs';

// Illustrative European option gamma for a fixed strike and volatility.
const spotSteps = 68;
const timeSteps = 35;
const mesh = Array.from({ length: timeSteps + 1 }, (_, timeIndex) => {
  const depth = timeIndex / timeSteps;
  const time = 0.15 + 1.32 * depth;
  const sigma = 0.24;
  const dispersion = sigma * Math.sqrt(time);
  return Array.from({ length: spotSteps + 1 }, (_, spotIndex) => {
    const position = spotIndex / spotSteps;
    const spot = 57 + position * 97;
    const d1 = (Math.log(spot / 104) + (0.03 + sigma * sigma / 2) * time) / dispersion;
    const gamma = normPdf(d1) / (spot * dispersion);
    return [
      0.02 + 0.86 * position + 0.24 * depth,
      1.12 - 0.54 * depth - 0.18 * position - 19 * gamma,
    ];
  });
});

function drawSurface(canvas, width, height) {
  if (!width || !height) return;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const context = canvas.getContext('2d');
  if (!context) return;
  context.scale(ratio, ratio);

  const ink = context.createLinearGradient(0, height * 0.85, width, height * 0.1);
  ink.addColorStop(0, 'rgba(189, 23, 57, 0)');
  ink.addColorStop(0.25, 'rgba(208, 24, 59, 0.31)');
  ink.addColorStop(0.62, 'rgba(255, 45, 85, 0.94)');
  ink.addColorStop(0.88, 'rgba(255, 43, 77, 0.78)');
  ink.addColorStop(1, 'rgba(189, 12, 47, 0.05)');

  function trace(points) {
    context.beginPath();
    points.forEach(([x, y], index) => {
      if (index) context.lineTo(x * width, y * height);
      else context.moveTo(x * width, y * height);
    });
    context.stroke();
  }

  context.strokeStyle = ink;
  context.lineWidth = 0.72;
  mesh.forEach((row, index) => {
    const depth = index / timeSteps;
    context.globalAlpha = 0.25 + 0.61 * Math.sin(depth * Math.PI);
    trace(row);
  });
  context.globalAlpha = 0.39;
  for (let index = 0; index <= spotSteps; index += 2) trace(mesh.map(row => row[index]));

  context.globalAlpha = 0.9;
  context.shadowColor = '#ff3158';
  context.shadowBlur = 17;
  context.lineWidth = 1.2;
  trace(mesh[8]);
  context.globalAlpha = 0.56;
  trace(mesh[28]);
}

export default function InterviewCaseSurface() {
  const canvas = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    const observer = new ResizeObserver(([{ contentRect }]) => drawSurface(element, contentRect.width, contentRect.height));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return <canvas className="il-case-surface" ref={canvas} aria-hidden="true"/>;
}
