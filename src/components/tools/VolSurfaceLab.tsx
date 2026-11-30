import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileJson, Loader2, Play, RotateCcw, ShieldAlert, Upload } from 'lucide-react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import ToolInput from './ToolInput';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToolRegister } from '@/agent/toolControl';
import { VOL_SURFACE_ENGINE_VERSION, VOL_SURFACE_INPUT_SCHEMA, buildDeterministicVolSurface, buildVolSurfaceDiagnosticsCsv, buildVolSurfaceJson, buildVolSurfacePointsCsv, normalizeVolSurfaceInput, parseVolSurfaceCsv } from '@/lib/volSurface.mjs';
import ToolPageLayout, { ToolMethodology } from './ToolPageLayout';
import { AssumptionSection, FocusCanvas, FocusPanel, type FocusView } from './FocusCanvas';
import VolSurfaceFigure from './VolSurfaceFigure';

type SourceKind = 'deterministic_fixture' | 'user_csv';
interface HistoryItem { run: number; id: string; name: string; status: string; quotes: number; }
const palette = ['#8099b8', '#6ba7a6', '#a59bc7', '#608cb8', '#9c9b8f', '#9ca7ab'];
const pct = (value: number, digits = 2) => `${(value * 100).toFixed(digits)}%`;
const num = (value: number, digits = 6) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits });
const download = (name: string, content: string, type: string) => { const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` })); const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url); };
const sampleCsv = (quotes: any[]) => `# ThePricingLibrary F-CAL-9 deterministic teaching fixture\n# Decimals: maturity in years, volatilities in decimal units. Rows must remain ordered.\nmaturity_years,forward,discount_factor,log_moneyness,implied_volatility,bid_volatility,ask_volatility\n${quotes.map((row) => [row.maturity, row.forward, row.discountFactor, row.logMoneyness, row.impliedVolatility, row.bidVolatility, row.askVolatility].join(',')).join('\n')}\n`;

const VolSurfaceLab: React.FC = () => {
  const [workspaceView, setWorkspaceView] = useState<FocusView>('explore');
  const [surfaceName, setSurfaceName] = useState('SPX deterministic teaching surface'); const [asOfDate, setAsOfDate] = useState('2026-07-19'); const [sourceKind, setSourceKind] = useState<SourceKind>('deterministic_fixture');
  const [quotes, setQuotes] = useState<any[]>(() => buildDeterministicVolSurface('clean')); const [selectedMaturity, setSelectedMaturity] = useState(0.75); const [selectedK, setSelectedK] = useState(0.075);
  const [result, setResult] = useState<any>(null); const [error, setError] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [history, setHistory] = useState<HistoryItem[]>([]);
  const [viewMaturity, setViewMaturity] = useState<number | null>(null);
  const [isolateSlice, setIsolateSlice] = useState(false);
  const workerRef = useRef<Worker | null>(null); const activeRef = useRef<string | null>(null); const serial = useRef(1); const nextRun = useRef(1); const fileRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => workerRef.current?.terminate(), []);
  const input = useMemo(() => ({ schemaVersion: VOL_SURFACE_INPUT_SCHEMA, surfaceName, asOfDate, sourceKind, interpolationMode: 'total_variance_bilinear', selectedMaturity, selectedLogMoneyness: selectedK, quotes }), [surfaceName, asOfDate, sourceKind, selectedMaturity, selectedK, quotes]);
  useToolRegister('volsurface', input, {});
  const invalidate = (action: () => void) => { workerRef.current?.terminate(); workerRef.current = null; activeRef.current = null; setBusy(false); action(); setResult(null); setError(null); };
  const loadPreset = (variant: 'clean' | 'calendar' | 'butterfly') => invalidate(() => { setQuotes(buildDeterministicVolSurface(variant)); setSourceKind('deterministic_fixture'); setSurfaceName(variant === 'clean' ? 'SPX deterministic teaching surface' : `SPX ${variant} violation fixture`); setAsOfDate('2026-07-19'); setSelectedMaturity(0.75); setSelectedK(0.075); });
  const uploadCsv = async (file: File | undefined) => { if (!file) return; try { const parsed = parseVolSurfaceCsv(await file.text()); const maturities = [...new Set(parsed.map((row: any) => row.maturity))] as number[]; const ks = [...new Set(parsed.map((row: any) => row.logMoneyness))] as number[]; invalidate(() => { setQuotes(parsed); setSourceKind('user_csv'); setSurfaceName(file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Uploaded surface'); setSelectedMaturity(maturities[Math.floor((maturities.length - 1) / 2)]); setSelectedK(ks.includes(0) ? 0 : ks[Math.floor((ks.length - 1) / 2)]); }); } catch (reason) { setResult(null); setError(reason instanceof Error ? reason.message : 'CSV rejected.'); } finally { if (fileRef.current) fileRef.current.value = ''; } };
  const run = async () => {
    setError(null); let normalized;
    try { normalized = normalizeVolSurfaceInput(input); } catch (reason) { setResult(null); setError(reason instanceof Error ? reason.message : 'Surface input rejected.'); return; }
    workerRef.current?.terminate(); const worker = new Worker(new URL('../../workers/volSurface.worker.mjs', import.meta.url), { type: 'module' }); workerRef.current = worker; const requestId = `vol-surface-${serial.current++}`; activeRef.current = requestId; setBusy(true); setResult(null);
    worker.onmessage = (event) => { if (event.data?.requestId !== activeRef.current) return; setBusy(false); activeRef.current = null; worker.terminate(); workerRef.current = null; if (event.data.type === 'error') { setError(event.data.error || 'Surface analysis failed.'); return; } const analysis = event.data.result; setResult(analysis); setHistory((items) => [{ run: nextRun.current++, id: analysis.analysisId, name: analysis.input.surfaceName, status: analysis.quality.status, quotes: analysis.quality.quoteCount }, ...items].slice(0, 8)); };
    worker.onerror = () => { if (activeRef.current === requestId) { setBusy(false); activeRef.current = null; setResult(null); setError('The local vol-surface worker stopped unexpectedly.'); } worker.terminate(); workerRef.current = null; };
    worker.postMessage({ type: 'analyze', requestId, input: normalized });
  };
  const smileData = useMemo(() => result ? result.slices[0].points.map((point: any, index: number) => Object.fromEntries([['k', point.logMoneyness], ...result.slices.map((slice: any) => [`T${slice.maturity}`, slice.points[index].impliedVolatility * 100])])) : [], [result]);
  const termData = useMemo(() => result ? result.slices.map((slice: any) => ({ maturity: slice.maturity, atmVol: slice.atmVolatility * 100, totalVariance: slice.atmTotalVariance })) : [], [result]);
  const heatBounds = useMemo(() => result ? [Math.min(...result.points.map((row: any) => row.impliedVolatility)), Math.max(...result.points.map((row: any) => row.impliedVolatility))] : [0, 1], [result]);
  const viewSlice = result?.slices.find((slice: { maturity: number }) => slice.maturity === viewMaturity)
    ?? result?.slices.reduce((closest: { maturity: number }, slice: { maturity: number }) =>
      Math.abs(slice.maturity - result.selectedPoint.maturity) < Math.abs(closest.maturity - result.selectedPoint.maturity) ? slice : closest);

  const runButton = <Button data-vol-surface-run="true" variant="finance" className="min-h-[44px]" disabled={busy} onClick={() => { setWorkspaceView('explore'); void run(); }}>
    {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Play className="mr-2 h-4 w-4" />}
    {busy ? 'Checking surface in worker…' : 'Analyze surface quality'}
  </Button>;
  const inspector = <>
    <AssumptionSection title="Surface data" summary={sourceKind === 'user_csv' ? 'User CSV' : 'Teaching fixture'} defaultOpen>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={() => loadPreset('clean')}>Clean fixture</Button>
        <Button size="sm" variant="outline" onClick={() => loadPreset('calendar')}>Calendar breach</Button>
        <Button size="sm" variant="outline" onClick={() => loadPreset('butterfly')}>Butterfly breach</Button>
      </div>
      <label className="space-y-1 text-xs text-muted-foreground">Surface name<ToolInput aria-label="Vol surface name" value={surfaceName} onChange={(event) => invalidate(() => setSurfaceName(event.target.value))} /></label><label className="space-y-1 text-xs text-muted-foreground">As-of date<ToolInput aria-label="Vol surface as of date" type="date" value={asOfDate} onChange={(event) => invalidate(() => setAsOfDate(event.target.value))} /></label>
      <input ref={fileRef} data-vol-surface-file="true" className="hidden" type="file" accept=".csv,text/csv" onChange={(event) => uploadCsv(event.target.files?.[0])} /><div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => fileRef.current?.click()}><Upload className="mr-2 h-4 w-4" />Upload CSV</Button><Button variant="outline" onClick={() => download('tpl-vol-surface-example.csv', sampleCsv(buildDeterministicVolSurface('clean')), 'text/csv')}><Download className="mr-2 h-4 w-4" />Example</Button></div>
      <p className="rounded-md border bg-secondary/20 p-3 text-xs text-muted-foreground">{quotes.length} submitted rows. Required CSV order: maturity increasing, then k increasing. The engine never sorts, fills, clips or extrapolates.</p>
    </AssumptionSection>
    <AssumptionSection title="Interpolation query" summary={selectedMaturity + 'y · k ' + selectedK} defaultOpen>
      <div className="grid grid-cols-2 gap-3"><label className="space-y-1 text-xs text-muted-foreground">Selected T (years)<ToolInput aria-label="Selected surface maturity" type="number" step="0.01" value={selectedMaturity} onChange={(event) => invalidate(() => setSelectedMaturity(Number(event.target.value)))} /></label><label className="space-y-1 text-xs text-muted-foreground">Selected k<ToolInput aria-label="Selected log moneyness" type="number" step="0.01" value={selectedK} onChange={(event) => invalidate(() => setSelectedK(Number(event.target.value)))} /></label></div>
    </AssumptionSection>
  </>;
  const sourceNotice = <p className="focus-canvas__status">
    Student · {sourceKind === 'user_csv' ? 'User CSV' : 'Teaching fixture'} · {quotes.length} submitted rows · k = ln(K/F) · w = sigma²T
  </p>;
  const runFeedback = error
    ? <Alert variant="destructive" data-vol-surface-error="true"><AlertTriangle className="h-4 w-4" /><AlertTitle>Surface rejected</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>
    : busy ? <p role="status" className="focus-canvas__status">Computing total variance and discrete arbitrage checks locally…</p>
    : null;

  return <ToolPageLayout focusCanvas title="Volatility Surface Quality & Interpolation Lab" metaDescription="Inspect an implied-volatility surface in total-variance coordinates, diagnose discrete static-arbitrage flags and interpolate without hidden extrapolation." headline="Volatility Surface Quality & Interpolation Lab" valueProp="Turn a volatility grid into defensible total-variance, interpolation and static-arbitrage evidence." supportingText="Load a real local CSV or a labelled teaching fixture. The engine preserves every submitted node, computes k = ln(K/F) and w = sigma²T, tests discrete call bounds, vertical spreads, butterfly convexity and calendar variance, then interpolates strictly inside the grid." trustSignals={[`Deterministic engine v${VOL_SURFACE_ENGINE_VERSION}`, 'JS/Python canonical contract', 'No clipping or hidden repair', 'In-grid total-variance interpolation', 'SHA + JSON + 2 CSV exports']} methodology={[{ label: 'Coordinates', content: 'Every node carries maturity, forward, discount factor and k = ln(K/F). Implied volatilities are decimal annualized inputs and total variance is w = sigma²T.' }, { label: 'Static-arbitrage screen', content: 'Discounted Black calls are checked for bounds, decreasing vertical spreads, convex butterfly slopes and non-decreasing total variance across submitted maturities.' }, { label: 'Interpolation', content: 'Piecewise linear interpolation acts on total variance across k and T. Forward is linear and discount factor log-linear in T. Extrapolation fails closed.' }, { label: 'Limits', content: 'These are discrete necessary diagnostics, not a continuous arbitrage-free proof. No smoothing, calibration, local vol, live feed or trading signal is inferred.' }]}>
    <div data-vol-surface-lab="true">
      <FocusCanvas eyebrow="Tools / Volatility" title="Volatility Surface Quality & Interpolation Lab"
        description="Inspect submitted smiles and an interpolated point on the same grid."
        headerActions={runButton} inspector={inspector} inspectorLabel="Dataset & query" views={{ explore: 'Explore surface' }}
        workspaceView={workspaceView} onWorkspaceViewChange={setWorkspaceView} wide>
        <div id="vol-surface-report" tabIndex={-1} data-vol-surface-results={result ? 'true' : undefined} className="min-w-0 scroll-mt-24">
          {runFeedback}
          <FocusPanel view="explore">
            {sourceNotice}
            <p className="focus-canvas__lead">In-grid total-variance interpolation. No clipping or hidden repair.</p>
            {result ? <div className="space-y-5">
              <VolSurfaceFigure slices={result.slices} selectedPoint={result.selectedPoint} maturity={viewSlice.maturity} onSelectMaturity={setViewMaturity} />
              <section id="vol-surface-2d" className="min-w-0 scroll-mt-24 border-y py-5" aria-labelledby="vol-surface-slices-title">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 id="vol-surface-slices-title" className="font-semibold">Smile slices</h3>
                    <p className="text-xs text-muted-foreground">Submitted implied volatility (%) against k = ln(K/F).</p>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-[#ff3654]" checked={isolateSlice} onChange={(event) => setIsolateSlice(event.target.checked)} /> Only {viewSlice.maturity}y</label>
                </div>
                <div className="mt-3 h-[310px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={smileData} margin={{ left: 0, right: 12, bottom: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                      <XAxis dataKey="k" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(value) => num(value, 3)} />
                      <YAxis domain={['auto', 'auto']} width={52} unit="%" />
                      <Tooltip labelFormatter={(value) => `k = ${num(Number(value), 4)}`} formatter={(value: number) => `${value.toFixed(4)}%`} />
                      <Legend />
                      {result.slices.map((slice: { maturity: number }, index: number) => {
                        const active = slice.maturity === viewSlice.maturity;
                        if (!active && isolateSlice) return null;
                        return <Line key={slice.maturity} type="linear" dataKey={`T${slice.maturity}`} name={`T=${slice.maturity}y`} stroke={active ? '#ff3654' : palette[index % palette.length]} strokeWidth={active ? 2.5 : 1.25} dot={{ r: active ? 3.25 : 2 }} isAnimationActive={false} />;
                      })}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </section>
              <section className="border-b pb-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{result.quality.status === 'PASS' ? 'No submitted-node arbitrage flag' : 'Potential static-arbitrage flags'}</h2>
                  <p className="mt-1 text-xs text-muted-foreground">{result.input.surfaceName} · {result.input.asOfDate}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{result.quality.quoteCount} quotes · {result.quality.maturityCount} maturities · {result.quality.logMoneynessCount} k nodes</p>
                </div>
                <Badge variant={result.quality.status === 'PASS' ? 'outline' : 'destructive'}>{result.quality.status}</Badge>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[['Selected IV', pct(result.selectedPoint.impliedVolatility, 4)], ['Selected total variance', num(result.selectedPoint.totalVariance, 8)], ['Selected strike', num(result.selectedPoint.strike, 4)], ['Bid/ask coverage', pct(result.quality.bidAskCoverage, 0)]].map(([label, value]) => (
                  <div key={label} className="min-w-0 border-t pt-2">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-1 break-words font-mono text-sm font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
            </div> : !runFeedback && <p className="focus-canvas__lead">Analyze the loaded surface to inspect its maturity slices and interpolated point.</p>}
          </FocusPanel>
          <FocusPanel view="analyze">
            {result ? <Tabs defaultValue="diagnostics">
              <TabsList className="h-auto w-full justify-start overflow-x-auto">
                <TabsTrigger value="diagnostics">Diagnostics</TabsTrigger>
                <TabsTrigger value="terms">Term structure &amp; grid</TabsTrigger>
                <TabsTrigger value="points">Points</TabsTrigger>
              </TabsList>
              <TabsContent value="diagnostics" className="space-y-4"><Alert variant={result.quality.status === 'PASS' ? 'default' : 'destructive'}>{result.quality.status === 'PASS' ? <CheckCircle2 className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}<AlertTitle>{result.quality.errorCount} error flags · {result.quality.warningCount} warnings</AlertTitle><AlertDescription>Flags are retained as evidence; submitted volatilities are never repaired.</AlertDescription></Alert><Card className="overflow-hidden"><div className="max-h-[460px] overflow-auto"><Table data-vol-surface-diagnostics="true"><TableHeader className="sticky top-0 bg-background"><TableRow><TableHead>Severity</TableHead><TableHead>Code</TableHead><TableHead>T</TableHead><TableHead>k</TableHead><TableHead>Message</TableHead></TableRow></TableHeader><TableBody>{result.diagnostics.map((row: any, index: number) => <TableRow key={`${row.code}-${index}`}><TableCell>{row.severity}</TableCell><TableCell className="font-mono text-xs">{row.code}</TableCell><TableCell>{row.maturityYears ?? '—'}</TableCell><TableCell>{row.logMoneyness ?? '—'}</TableCell><TableCell>{row.message}</TableCell></TableRow>)}</TableBody></Table></div></Card><Card className="overflow-hidden"><div className="max-h-[360px] overflow-auto"><Table><TableHeader className="sticky top-0 bg-background"><TableRow><TableHead>T</TableHead><TableHead>ATM vol</TableHead><TableHead>ATM w</TableHead><TableHead>Skew dσ/dk</TableHead><TableHead>Curvature d²σ/dk²</TableHead></TableRow></TableHeader><TableBody>{result.slices.map((slice: any) => <TableRow key={slice.maturity}><TableCell>{slice.maturity}y</TableCell><TableCell>{pct(slice.atmVolatility, 4)}</TableCell><TableCell>{num(slice.atmTotalVariance, 8)}</TableCell><TableCell>{num(slice.skew, 6)}</TableCell><TableCell>{num(slice.curvature, 6)}</TableCell></TableRow>)}</TableBody></Table></div></Card></TabsContent>
              <TabsContent value="terms" className="space-y-4"><Card className="p-5"><h3 className="font-semibold">ATM term structure</h3><p className="text-xs text-muted-foreground">ATM volatility and total variance remain distinct.</p><div className="mt-3 h-[260px]"><ResponsiveContainer width="100%" height="100%"><LineChart data={termData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="maturity" unit="y" /><YAxis yAxisId="vol" domain={['auto', 'auto']} /><YAxis yAxisId="variance" orientation="right" domain={['auto', 'auto']} /><Tooltip /><Legend /><Line yAxisId="vol" dataKey="atmVol" name="ATM vol (%)" stroke="#ef4444" dot /><Line yAxisId="variance" dataKey="totalVariance" name="ATM total variance" stroke="#3b82f6" dot /></LineChart></ResponsiveContainer></div></Card>
              <Card className="overflow-hidden p-5"><h3 className="font-semibold">Volatility heatmap</h3><div className="mt-4 overflow-x-auto"><div className="grid min-w-[480px] gap-1" style={{ gridTemplateColumns: `90px repeat(${result.quality.logMoneynessCount}, minmax(65px, 1fr))` }}><div />{result.slices[0].points.map((point: any) => <div key={point.logMoneyness} className="p-1 text-center font-mono text-xs">k={point.logMoneyness}</div>)}{result.slices.flatMap((slice: any) => [<div key={`t-${slice.maturity}`} className="p-2 font-mono text-xs">T={slice.maturity}y</div>, ...slice.points.map((point: any) => { const t = (point.impliedVolatility - heatBounds[0]) / ((heatBounds[1] - heatBounds[0]) || 1); return <div key={`${slice.maturity}-${point.logMoneyness}`} title={`T ${slice.maturity}, k ${point.logMoneyness}, IV ${pct(point.impliedVolatility, 4)}`} className="rounded p-2 text-center font-mono text-xs text-white" style={{ background: `rgba(220,38,38,${0.25 + 0.75 * t})` }}>{pct(point.impliedVolatility)}</div>; })])}</div></div></Card></TabsContent>
              <TabsContent value="points"><Card className="overflow-hidden"><div className="max-h-[520px] overflow-auto"><Table data-vol-surface-points="true"><TableHeader className="sticky top-0 bg-background"><TableRow><TableHead>T</TableHead><TableHead className="sticky left-0 bg-background">k</TableHead><TableHead>F</TableHead><TableHead>K</TableHead><TableHead>IV</TableHead><TableHead>w</TableHead><TableHead>Call/F</TableHead></TableRow></TableHeader><TableBody>{result.points.map((row: any) => <TableRow key={`${row.maturity}-${row.logMoneyness}`}><TableCell>{row.maturity}</TableCell><TableCell className="sticky left-0 bg-background">{row.logMoneyness}</TableCell><TableCell>{num(row.forward, 4)}</TableCell><TableCell>{num(row.strike, 4)}</TableCell><TableCell>{pct(row.impliedVolatility, 4)}</TableCell><TableCell>{num(row.totalVariance, 8)}</TableCell><TableCell>{num(row.normalizedCall, 8)}</TableCell></TableRow>)}</TableBody></Table></div></Card></TabsContent>
            </Tabs> : !runFeedback && <p className="focus-canvas__lead">Analyze the loaded surface to inspect the term structure and diagnostics.</p>}
          </FocusPanel>
          <FocusPanel view="evidence">
            <div className="space-y-5">
              {result && <>
                <Card className="p-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Versioned evidence</h3><p className="text-xs text-muted-foreground">All files carry engine v{result.engineVersion} and the same analysis SHA.</p><p className="mt-1 break-all font-mono text-[10px] text-muted-foreground">SHA-256 {result.analysisId}</p></div><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => download(`vol-surface-${result.analysisId.slice(0, 12)}.json`, buildVolSurfaceJson(result), 'application/json')}><FileJson className="mr-2 h-4 w-4" />JSON</Button><Button size="sm" variant="outline" onClick={() => download(`vol-surface-points-${result.analysisId.slice(0, 12)}.csv`, buildVolSurfacePointsCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Points CSV</Button><Button size="sm" variant="outline" onClick={() => download(`vol-surface-diagnostics-${result.analysisId.slice(0, 12)}.csv`, buildVolSurfaceDiagnosticsCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Diagnostics CSV</Button></div></div></Card>
                <Card className="space-y-3 p-5">{Object.entries(result.conventions).map(([key, value]) => <div key={key} className="grid gap-1 border-b pb-3 last:border-0 sm:grid-cols-[170px_1fr]"><span className="font-mono text-xs">{key}</span><span className="text-sm text-muted-foreground">{String(value)}</span></div>)}</Card><Alert><AlertTriangle className="h-4 w-4" /><AlertTitle>Deliberate v1 limits</AlertTitle><AlertDescription><ul className="mt-2 list-disc space-y-1 pl-5">{result.limitations.map((item: string) => <li key={item}>{item}</li>)}</ul></AlertDescription></Alert>
              </>}
              <Card className="p-5"><div className="flex items-center justify-between"><div><h2 className="font-semibold">Successful session history</h2><p className="text-xs text-muted-foreground">Accepted datasets enter history even when diagnostics flag arbitrage; invalid schemas never do.</p></div><Button size="sm" variant="ghost" disabled={!history.length} onClick={() => setHistory([])}><RotateCcw className="mr-2 h-4 w-4" />Clear</Button></div>{history.length ? <div className="mt-4 overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Run</TableHead><TableHead>Surface</TableHead><TableHead>Status</TableHead><TableHead>Quotes</TableHead><TableHead>Analysis</TableHead></TableRow></TableHeader><TableBody>{history.map((item) => <TableRow key={item.run}><TableCell>Run {item.run}</TableCell><TableCell>{item.name}</TableCell><TableCell>{item.status}</TableCell><TableCell>{item.quotes}</TableCell><TableCell className="font-mono text-xs">{item.id.slice(0, 12)}</TableCell></TableRow>)}</TableBody></Table></div> : <p className="mt-4 text-sm text-muted-foreground">No successful surface analysis in this session yet.</p>}</Card>
              <ToolMethodology />
            </div>
          </FocusPanel>
        </div>
      </FocusCanvas>
    </div>
  </ToolPageLayout>;

};

export default VolSurfaceLab;
