import { useId, useMemo, useState } from 'react';

type SurfaceCoordinate = { maturity: number; logMoneyness: number; impliedVolatility: number };
type SurfaceSlice = { maturity: number; points: SurfaceCoordinate[] };
type Projected = { x: number; y: number; depth: number };

const volatility = (value: number) => `${(value * 100).toFixed(3)}%`;
const pointList = (points: Projected[]) => points.map(({ x, y }) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
const valueLabel = (value: number) => Number(value.toPrecision(5)).toString();

export default function VolSurfaceFigure({ slices, selectedPoint, maturity, onSelectMaturity }: {
  slices: SurfaceSlice[];
  selectedPoint: SurfaceCoordinate;
  maturity: number;
  onSelectMaturity: (value: number) => void;
}) {
  const labelId = useId();
  const [camera, setCamera] = useState(34);
  const [inspectedK, setInspectedK] = useState(0);
  const selectedSlice = slices.find((slice) => slice.maturity === maturity) ?? slices[0];
  const inspected = selectedSlice.points.find((point) => point.logMoneyness === inspectedK)
    ?? selectedSlice.points.find((point) => Math.abs(point.logMoneyness - inspectedK) <= 1e-12)
    ?? selectedSlice.points.find((point) => Math.abs(point.logMoneyness) < 1e-12)
    ?? selectedSlice.points[0];
  const geometry = useMemo(() => {
    const observed = slices.flatMap((slice) => slice.points);
    const ks = slices[0].points.map((point) => point.logMoneyness);
    const [minK, maxK] = [ks[0], ks.at(-1)!];
    const [minT, maxT] = [slices[0].maturity, slices.at(-1)!.maturity];
    const volValues = [...observed.map((point) => point.impliedVolatility), selectedPoint.impliedVolatility];
    const lowVol = Math.min(...volValues);
    const highVol = Math.max(...volValues);
    const padding = Math.max((highVol - lowVol) * 0.1, 0.0025);
    const floor = Math.max(0, lowVol - padding);
    const ceiling = highVol + padding;
    const angle = camera * Math.PI / 180;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const project = (k: number, t: number, iv: number): Projected => {
      const spread = (k - minK) / (maxK - minK) - 0.5;
      const tenor = ((t - minT) / (maxT - minT) - 0.5) * 0.83;
      const height = (iv - floor) / (ceiling - floor);
      const depth = -spread * sine + tenor * cosine;
      return { x: 352 + 392 * (spread * cosine + tenor * sine), y: 268 - 132 * depth - 177 * height, depth };
    };
    const grid = slices.map((slice) => slice.points.map((point) =>
      project(point.logMoneyness, point.maturity, point.impliedVolatility)));
    const cells = grid.slice(1).flatMap((row, i) => row.slice(1).map((right, j) => {
      const corners = [grid[i][j], grid[i][j + 1], right, row[j]];
      const height = corners.reduce((sum, point) => sum + point.y, 0) / 4;
      return { key: `${i}-${j}`, points: pointList(corners), depth: corners.reduce((sum, point) => sum + point.depth, 0) / 4, lightness: 16 + (1 - height / 390) * 19 };
    })).sort((a, b) => b.depth - a.depth);
    return { floor, ceiling, minK, maxK, minT, maxT, ks, project, grid, cells };
  }, [slices, selectedPoint, camera]);
  const { floor, ceiling, minK, maxK, minT, maxT, ks, project, grid, cells } = geometry;
  const active = slices.indexOf(selectedSlice);
  const inspectedPoint = project(inspected.logMoneyness, inspected.maturity, inspected.impliedVolatility);
  const query = project(selectedPoint.logMoneyness, selectedPoint.maturity, selectedPoint.impliedVolatility);
  const axesOrigin = project(minK, minT, floor);
  const kEnd = project(maxK, minT, floor);
  const maturityEnd = project(maxK, maxT, floor);
  const volatilityEnd = project(minK, minT, ceiling);
  const queryIsNode = slices.some((slice) => Math.abs(slice.maturity - selectedPoint.maturity) < 1e-12
    && slice.points.some((point) => Math.abs(point.logMoneyness - selectedPoint.logMoneyness) < 1e-12));

  return (
    <figure className="min-w-0 border-y py-5" data-vol-surface-mesh="true">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="text-xl font-semibold">Implied volatility surface</h3>
          <p className="mt-1 text-xs text-muted-foreground">Annualized implied volatility (%) across forward log-moneyness and maturity.</p>
        </div>
        <a className="text-sm text-primary underline-offset-4 hover:underline" href="#vol-surface-2d">View 2D slices</a>
      </header>
      <svg viewBox="0 0 660 384" className="mt-2 block max-h-[440px] w-full min-w-0" role="img"
        aria-label="Projected implied volatility mesh from submitted quote nodes" aria-describedby={labelId}>
        <g fill="none" stroke="#68819e" strokeOpacity=".33" strokeWidth="1">
          {ks.map((k) => <polyline key={k} points={pointList([project(k, minT, floor), project(k, maxT, floor)])}/>)}
          {slices.map(({ maturity: t }) => <polyline key={t} points={pointList([project(minK, t, floor), project(maxK, t, floor)])}/>)}
        </g>
        <g stroke="#91aac5" strokeWidth="1" fill="none">
          <polyline points={pointList([axesOrigin, kEnd, maturityEnd])}/>
          <polyline points={pointList([axesOrigin, volatilityEnd])}/>
        </g>
        {cells.map((cell) => <polygon key={cell.key} points={cell.points} fill={`hsl(214 30% ${cell.lightness}%)`} fillOpacity=".87" stroke="#6684a4" strokeOpacity=".69" strokeWidth="1"/>)}
        <polyline points={pointList(grid[active])} fill="none" stroke="#ff3654" strokeWidth="3" strokeLinejoin="round"/>
        {grid.flatMap((row, t) => row.map((point, k) => <circle key={`${t}-${k}`} cx={point.x} cy={point.y} r={t === active ? 3.2 : 2}
          fill={t === active ? '#ff6880' : '#9eb6ce'} className="cursor-pointer"
          onClick={() => { onSelectMaturity(slices[t].maturity); setInspectedK(slices[t].points[k].logMoneyness); }}/>))}
        <circle cx={inspectedPoint.x} cy={inspectedPoint.y} r="6" fill="none" stroke="#f8f9fb" strokeWidth="2"/>
        {!queryIsNode && <rect x={query.x - 4} y={query.y - 4} width="8" height="8" transform={`rotate(45 ${query.x} ${query.y})`} fill="#f8f9fb" stroke="#07090d"/>}
        <g className="fill-muted-foreground font-mono" fontSize="17">
          <text x={volatilityEnd.x - 11} y={volatilityEnd.y - 23} textAnchor="end">IV (%)</text>
          <text x={axesOrigin.x} y={axesOrigin.y + 24} textAnchor="middle">k {valueLabel(minK)}</text>
          <text x={kEnd.x - 4} y={kEnd.y + 23} textAnchor="end">{valueLabel(maxK)}</text>
          <text x={maturityEnd.x + 18} y={maturityEnd.y + 21} textAnchor="end">T {valueLabel(maxT)}y</text>
          {[0, 0.5, 1].map((fraction) => {
            const value = floor + fraction * (ceiling - floor);
            const point = project(minK, minT, value);
            return <text key={fraction} x={point.x - 9} y={point.y + 5} textAnchor="end">{valueLabel(value * 100)}</text>;
          })}
        </g>
      </svg>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="min-w-0 text-xs text-muted-foreground">Surface rotation
          <input className="mt-2 block w-full accent-[#ff3654]" type="range" min="15" max="60" step="1" value={camera}
            aria-valuetext={`${camera} degrees`} onChange={(event) => setCamera(Number(event.target.value))}/>
        </label>
        <label className="min-w-0 text-xs text-muted-foreground">Submitted maturity
          <select className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground" value={selectedSlice.maturity} onChange={(event) => onSelectMaturity(Number(event.target.value))}>
            {slices.map((slice) => <option value={slice.maturity} key={slice.maturity}>{slice.maturity} years</option>)}
          </select>
        </label>
        <label className="min-w-0 text-xs text-muted-foreground">Submitted log-moneyness
          <select className="mt-1 block w-full rounded-md border border-input bg-background px-2 py-2 text-sm text-foreground" value={inspected.logMoneyness} onChange={(event) => setInspectedK(Number(event.target.value))}>
            {selectedSlice.points.map(({ logMoneyness: k }) => <option value={k} key={k}>{k === 0 ? '0 · ATM' : k}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-3 break-words font-mono text-xs" aria-live="polite">
        Submitted node · T {inspected.maturity}y · k {inspected.logMoneyness} · IV {volatility(inspected.impliedVolatility)}
      </p>
      <figcaption className="mt-2 text-xs leading-relaxed text-muted-foreground" id={labelId}>
        Each dot is a submitted node. The raspberry line marks the chosen maturity. The faces connect adjacent nodes as a visual guide.
        {!queryIsNode && ` The white diamond shows the engine’s separate interpolated query at T ${selectedPoint.maturity}y, k ${selectedPoint.logMoneyness}, IV ${volatility(selectedPoint.impliedVolatility)}.`}
        {' '}Extrapolation is forbidden.
      </figcaption>
    </figure>
  );
}
