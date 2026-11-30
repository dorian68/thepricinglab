import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Download, FileJson, Loader2, Play, RotateCcw } from 'lucide-react';
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import ToolInput from './ToolInput';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToolRegister } from '@/agent/toolControl';
import {
  BLACK_SCHOLES_ENGINE_VERSION,
  BLACK_SCHOLES_INPUT_SCHEMA,
  buildBlackScholesJson,
  buildBlackScholesScenarioCsv,
  buildBlackScholesSensitivityCsv,
  normalizeBlackScholesInput,
} from '@/lib/blackScholes.mjs';
import ToolPageLayout, { ToolMethodology } from './ToolPageLayout';
import { readInterviewToolContext } from '@/lib/interviewToolContext.mjs';
import './BlackScholesEditorial.css';
import BlackScholesExplorer, { BlackScholesLiveAnalysis, readExplorerSnapshot } from './BlackScholesExplorer';
import type { BlackScholesSnapshot } from './BlackScholesExplorer';
import { AssumptionSection, FocusCanvas, FocusPanel } from './FocusCanvas';
import type { FocusView } from './FocusCanvas';

type QuoteMode = 'volatility' | 'market_price';
type OptionType = 'call' | 'put';
type Position = 'long' | 'short';
type SensitivityAxis = 'spot' | 'volatility' | 'maturity';

interface HistoryItem {
  run: number;
  analysisId: string;
  optionType: OptionType;
  quoteMode: QuoteMode;
  unitPrice: number;
  impliedVolatility: number;
  currency: string;
}

const selectClassName = 'h-10 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring';
const formatNumber = (value: number, digits = 4) => Number(value).toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: Math.min(2, digits) });
const formatMoney = (value: number, currency: string, digits = 4) => `${currency} ${formatNumber(value, digits)}`;
const formatPercent = (value: number, digits = 2) => `${formatNumber(value * 100, digits)}%`;

function PricingTicketField({ label, unit, children }: { label: string; unit?: string; children: React.ReactNode }) {
  return (
    <label className="bs-editorial__field">
      <span>{label}</span>
      <span className="bs-editorial__value" data-unit={unit || undefined}>
        {children}
        {unit && <span className="bs-editorial__unit" aria-hidden="true">{unit}</span>}
      </span>
    </label>
  );
}


const downloadTextFile = (fileName: string, content: string, mediaType: string) => {
  const objectUrl = URL.createObjectURL(new Blob([content], { type: `${mediaType};charset=utf-8` }));
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
};

const BlackScholesLab: React.FC = () => {
  const initial = useMemo(() => readInterviewToolContext(window.location.search), []);
  const [quoteMode, setQuoteMode] = useState<QuoteMode>('volatility');
  const [optionType, setOptionType] = useState<OptionType>(initial.optionType || 'call');
  const [spot, setSpot] = useState(initial.spot ?? 100);
  const [strike, setStrike] = useState(initial.strike ?? 100);
  const [maturityDays, setMaturityDays] = useState(initial.maturityDays ?? 365);
  const [riskFreeRatePercent, setRiskFreeRatePercent] = useState(initial.riskFreeRate ?? 5);
  const [dividendYieldPercent, setDividendYieldPercent] = useState(initial.dividendYield ?? 0);
  const [volatilityPercent, setVolatilityPercent] = useState(initial.volatility ?? 20);
  const [marketPrice, setMarketPrice] = useState(10.4505756);
  const [currency, setCurrency] = useState(initial.currency || 'USD');
  const [position, setPosition] = useState<Position>(initial.position || 'long');
  const [quantity, setQuantity] = useState(initial.quantity ?? 1);
  const [multiplier, setMultiplier] = useState(initial.multiplier ?? 100);
  const [spotShockPercent, setSpotShockPercent] = useState(initial.spotShockPercent ?? 10);
  const [volShockPointsPercent, setVolShockPointsPercent] = useState(initial.volShockPointsPercent ?? 5);
  const [daysShock, setDaysShock] = useState(initial.daysShock ?? 30);
  const [sensitivityAxis, setSensitivityAxis] = useState<SensitivityAxis>('spot');
  const [result, setResult] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [reference, setReference] = useState<BlackScholesSnapshot | null>(null);
  const [workspaceView, setWorkspaceView] = useState<FocusView>('explore');
  const [analysisTab, setAnalysisTab] = useState('prices');
  const workerRef = useRef<Worker | null>(null);
  const activeRequestRef = useRef<string | null>(null);
  const requestSerial = useRef(1);
  const nextRun = useRef(1);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const invalidate = (action: () => void) => {
    workerRef.current?.terminate();
    workerRef.current = null;
    activeRequestRef.current = null;
    setBusy(false);
    action();
    setResult(null);
    setError(null);
  };
  const setAgentNumber = (value: unknown, setter: (next: number) => void, scale: number, label: string) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      invalidate(() => {});
      setError(`${label} from the agent must be a finite JSON number.`);
      return;
    }
    invalidate(() => setter(value * scale));
  };

  const input = useMemo(() => ({
    schemaVersion: BLACK_SCHOLES_INPUT_SCHEMA,
    quoteMode,
    optionType,
    spot,
    strike,
    maturityYears: maturityDays / 365,
    dayCount: 'ACT/365F',
    riskFreeRate: riskFreeRatePercent / 100,
    dividendYield: dividendYieldPercent / 100,
    volatility: quoteMode === 'volatility' ? volatilityPercent / 100 : null,
    marketPrice: quoteMode === 'market_price' ? marketPrice : null,
    currency,
    position,
    quantity,
    multiplier,
    shocks: { spotPct: spotShockPercent, volPoints: volShockPointsPercent, days: daysShock },
  }), [quoteMode, optionType, spot, strike, maturityDays, riskFreeRatePercent, dividendYieldPercent, volatilityPercent, marketPrice, currency, position, quantity, multiplier, spotShockPercent, volShockPointsPercent, daysShock]);

  useToolRegister('bs-pricer', input, {
    quoteMode: (value: QuoteMode) => invalidate(() => setQuoteMode(value)),
    optionType: (value: OptionType) => invalidate(() => setOptionType(value)),
    spot: (value: unknown) => setAgentNumber(value, setSpot, 1, 'spot'),
    strike: (value: unknown) => setAgentNumber(value, setStrike, 1, 'strike'),
    maturityYears: (value: unknown) => setAgentNumber(value, setMaturityDays, 365, 'maturityYears'),
    riskFreeRate: (value: unknown) => setAgentNumber(value, setRiskFreeRatePercent, 100, 'riskFreeRate'),
    dividendYield: (value: unknown) => setAgentNumber(value, setDividendYieldPercent, 100, 'dividendYield'),
    volatility: (value: unknown) => setAgentNumber(value, setVolatilityPercent, 100, 'volatility'),
    marketPrice: (value: unknown) => setAgentNumber(value, setMarketPrice, 1, 'marketPrice'),
  });

  const run = () => {
    workerRef.current?.terminate();
    setResult(null);
    setError(null);
    setBusy(true);
    let validatedInput: any;
    try {
      validatedInput = normalizeBlackScholesInput(input);
    } catch (validationError) {
      setError(validationError instanceof Error ? validationError.message : 'Black-Scholes input validation failed.');
      setBusy(false);
      activeRequestRef.current = null;
      workerRef.current = null;
      return;
    }
    const requestId = `bs-${requestSerial.current++}`;
    activeRequestRef.current = requestId;
    const worker = new Worker(new URL('../../workers/blackScholes.worker.mjs', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (event) => {
      if (event.data?.requestId !== activeRequestRef.current) return;
      if (event.data.type === 'error') {
        setError(event.data.error || 'Black-Scholes analysis failed.');
      } else if (event.data.type === 'result') {
        const analysis = event.data.result;
        setResult(analysis);
        setHistory((current) => [{
          run: nextRun.current++,
          analysisId: analysis.analysisId,
          optionType: analysis.input.optionType,
          quoteMode: analysis.input.quoteMode,
          unitPrice: analysis.selected.unitPrice,
          impliedVolatility: analysis.quote.impliedVolatility,
          currency: analysis.input.currency,
        }, ...current].slice(0, 8));
      }
      setBusy(false);
      activeRequestRef.current = null;
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.onerror = (event) => {
      if (requestId === activeRequestRef.current) {
        setError(event.message || 'Black-Scholes worker failed.');
        setBusy(false);
        activeRequestRef.current = null;
      }
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
    worker.postMessage({ type: 'analyze', requestId, input: validatedInput });
  };

  const resultCurrency = result?.input.currency ?? currency;
  const sessionHistory = useRef<HTMLDetailsElement>(null);
  const sensitivityPlot = (axis: SensitivityAxis) => {
    const axisLabel = { spot: 'Spot', volatility: 'Volatility', maturity: 'Maturity' }[axis];
    const reference = { spot: result.input.spot, volatility: result.quote.impliedVolatility, maturity: result.input.maturityYears }[axis];
    const formatAxis = (value: number) => {
      if (axis === 'volatility') return formatPercent(value, 1);
      if (axis === 'maturity') return `${formatNumber(value, 2)}y`;
      return formatNumber(value, 1);
    };
    return <div className="bs-editorial__plot" data-bs-sensitivity-chart="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={result.sensitivities[axis]} margin={{ top: 10, right: 14, left: 2, bottom: 5 }}>
          <CartesianGrid vertical={false} stroke="var(--line-2)" strokeOpacity={0.55} />
          <XAxis type="number" dataKey="x" domain={['dataMin', 'dataMax']} tickFormatter={formatAxis} minTickGap={24} tick={{ fill: 'var(--mute)', fontSize: 11 }} />
          <YAxis width={55} tickFormatter={(value) => formatNumber(Number(value), 0)} tick={{ fill: 'var(--mute)', fontSize: 11 }} />
          <Tooltip
            contentStyle={{ backgroundColor: 'var(--panel)', border: '1px solid var(--line-2)', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-mono)', fontSize: 12 }}
            labelStyle={{ color: 'var(--text-2)' }}
            itemStyle={{ color: 'var(--white)' }}
            labelFormatter={(value) => `${axisLabel}: ${formatAxis(Number(value))}`}
            formatter={(value) => [formatMoney(Number(value), resultCurrency, 2), 'Portfolio value']}
          />
          <ReferenceLine x={reference} stroke="var(--mute)" strokeDasharray="3 5" />
          <ReferenceDot x={reference} y={result.selected.portfolioValue} r={4} fill="var(--red)" stroke="var(--bg)" />
          <Line type="monotone" dataKey="portfolioValue" stroke="var(--red)" strokeWidth={2} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>;
  };

  const startingInputs = useRef({ ...input, marketPrice });
  const preview = useMemo(() => {
    try { return { value: readExplorerSnapshot(input), error: null }; }
    catch (issue) { return { value: null, error: issue instanceof Error ? issue.message : 'Check the declared assumptions.' }; }
  }, [input]);

  useEffect(() => {
    const openFromHash = () => {
      if (['#tool-methodology', '#bs-session-history'].includes(window.location.hash)) {
        setWorkspaceView('evidence');
        if (window.location.hash === '#bs-session-history' && sessionHistory.current) sessionHistory.current.open = true;
        requestAnimationFrame(() => document.getElementById(window.location.hash.slice(1))?.scrollIntoView());
      } else if (window.location.hash === '#bs-full-lab') setWorkspaceView('analyze');
    };
    openFromHash();
    window.addEventListener('hashchange', openFromHash);
    return () => window.removeEventListener('hashchange', openFromHash);
  }, []);

  const reset = () => invalidate(() => {
    const start = startingInputs.current;
    setQuoteMode(start.quoteMode);
    setOptionType(start.optionType);
    setSpot(start.spot);
    setStrike(start.strike);
    setMaturityDays(start.maturityYears * 365);
    setRiskFreeRatePercent(start.riskFreeRate * 100);
    setDividendYieldPercent(start.dividendYield * 100);
    setVolatilityPercent(start.volatility! * 100);
    setMarketPrice(start.marketPrice);
    setCurrency(start.currency);
    setPosition(start.position);
    setQuantity(start.quantity);
    setMultiplier(start.multiplier);
    setSpotShockPercent(start.shocks.spotPct);
    setVolShockPointsPercent(start.shocks.volPoints);
    setDaysShock(start.shocks.days);
    setReference(null);
  });

  const assumptions = <div className="focus-bs-inspector">
    <AssumptionSection title="Contract" summary={'K ' + formatNumber(strike, 2)} defaultOpen>
      <PricingTicketField label="Option">
                  <select aria-label="BS option type" className={selectClassName} value={optionType} onChange={(event) => invalidate(() => setOptionType(event.target.value as OptionType))}>
                    <option value="call">Call</option>
                    <option value="put">Put</option>
                  </select>
                </PricingTicketField>
      <PricingTicketField label="Strike" unit={currency}>
                  <ToolInput aria-label="BS strike" type="number" min="0.00000001" value={strike} onChange={(event) => invalidate(() => setStrike(Number(event.target.value)))} />
                </PricingTicketField>
                <PricingTicketField label="Maturity" unit="days">
                  <ToolInput aria-label="BS maturity days" type="number" min="0" max="10950" value={maturityDays} onChange={(event) => invalidate(() => setMaturityDays(Number(event.target.value)))} />
                </PricingTicketField>
    </AssumptionSection>
    <AssumptionSection title="Market" summary={quoteMode === 'volatility' ? 'σ ' + volatilityPercent + '%' : 'Observed price'}>
      <div className="bs-desk__mode" role="group" aria-label="Quote objective">
                <div className="bs-desk__mode-buttons">
                  <Button size="sm" variant={quoteMode === 'volatility' ? 'secondary' : 'ghost'} aria-pressed={quoteMode === 'volatility'} onClick={() => invalidate(() => setQuoteMode('volatility'))}>Price</Button>
                  <Button size="sm" variant={quoteMode === 'market_price' ? 'secondary' : 'ghost'} aria-pressed={quoteMode === 'market_price'} onClick={() => invalidate(() => setQuoteMode('market_price'))}>Implied vol</Button>
                </div>
                <p className="bs-desk__mode-description">{quoteMode === 'volatility' ? 'Price from declared volatility' : 'Implied volatility from observed option price'}</p>
              </div>
      <PricingTicketField label="Spot" unit={currency}>
                  <ToolInput aria-label="BS spot" type="number" min="0.00000001" value={spot} onChange={(event) => invalidate(() => setSpot(Number(event.target.value)))} />
                </PricingTicketField>
      {quoteMode === 'volatility' ? (
                  <PricingTicketField key="volatility" label="Volatility σ" unit="%">
                    <ToolInput aria-label="BS volatility" type="number" min="0" max="500" step="0.1" value={volatilityPercent} onChange={(event) => invalidate(() => setVolatilityPercent(Number(event.target.value)))} />
                  </PricingTicketField>
                ) : (
                  <PricingTicketField key="market-price" label="Observed option price" unit={currency}>
                    <ToolInput aria-label="BS market price" type="number" min="0" step="0.0001" value={marketPrice} onChange={(event) => invalidate(() => setMarketPrice(Number(event.target.value)))} />
                  </PricingTicketField>
                )}
    </AssumptionSection>
    <AssumptionSection title="Rates & conventions" summary={'r ' + riskFreeRatePercent + '% · q ' + dividendYieldPercent + '%'}>
      <label className="space-y-1.5 text-xs text-muted-foreground">Currency<ToolInput aria-label="BS currency" maxLength={3} value={currency} onChange={(event) => invalidate(() => setCurrency(event.target.value.toUpperCase()))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Day-count<ToolInput value="ACT/365F" readOnly aria-label="BS day count" /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Risk-free r (%)<ToolInput aria-label="BS risk-free rate" type="number" step="0.1" value={riskFreeRatePercent} onChange={(event) => invalidate(() => setRiskFreeRatePercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Dividend q (%)<ToolInput aria-label="BS dividend yield" type="number" step="0.1" value={dividendYieldPercent} onChange={(event) => invalidate(() => setDividendYieldPercent(Number(event.target.value)))} /></label>
      <p className="focus-canvas__status">Continuous rates and dividends. Maturity in calendar days under ACT/365F.</p>
    </AssumptionSection>
    <AssumptionSection title="Position settings" summary={position + ' ' + quantity + ' × ' + multiplier}>
      <label className="space-y-1.5 text-xs text-muted-foreground">Position<select aria-label="BS position" className={selectClassName} value={position} onChange={(event) => invalidate(() => setPosition(event.target.value as Position))}><option value="long">Long</option><option value="short">Short</option></select></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Quantity<ToolInput aria-label="BS quantity" type="number" min="1" step="1" value={quantity} onChange={(event) => invalidate(() => setQuantity(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Multiplier<ToolInput aria-label="BS multiplier" type="number" min="0.00000001" value={multiplier} onChange={(event) => invalidate(() => setMultiplier(Number(event.target.value)))} /></label>
    </AssumptionSection>
    <AssumptionSection title="Exact shocks" summary={'±' + spotShockPercent + '% spot · ±' + volShockPointsPercent + ' vol pp · ' + daysShock + ' d'}>
      <label className="space-y-1.5 text-xs text-muted-foreground">Spot shock ± (%)<ToolInput aria-label="BS spot shock" type="number" min="0" max="95" step="0.1" value={spotShockPercent} onChange={(event) => invalidate(() => setSpotShockPercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Vol shock ± (pts)<ToolInput aria-label="BS volatility shock" type="number" min="0" max="500" step="0.1" value={volShockPointsPercent} onChange={(event) => invalidate(() => setVolShockPointsPercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Time forward (days)<ToolInput aria-label="BS days shock" type="number" min="0" max="10950" step="1" value={daysShock} onChange={(event) => invalidate(() => setDaysShock(Number(event.target.value)))} /></label>
    </AssumptionSection>
  </div>;

  return (
    <ToolPageLayout focusCanvas
      title="Black-Scholes Pricing & IV Lab"
      metaDescription="Price European calls and puts, invert strict implied volatility, inspect signed Greeks and scenarios, and export SHA-bound evidence."
      headline="Black-Scholes Pricing & IV Lab"
      valueProp="Price a European option and explain its risks."
      supportingText="The canonical European Black-Scholes-Merton model uses continuous rates and dividend yield. A successful analysis is calculated in a local worker and bound to its inputs by SHA-256."
    >
      <div className="bs-editorial" data-black-scholes-lab="true">
        <FocusCanvas title={<>Black-Scholes <em>Explorer</em></>}
          eyebrow={<><Link to="/tools">Tools</Link> / Derivatives</>}
          description="Change an assumption. Follow the effect."
          inspector={assumptions} inspectorHint="Changes apply to the same contract in every view."
          workspaceView={workspaceView} onWorkspaceViewChange={setWorkspaceView}>
          <FocusPanel view="explore">
            <BlackScholesExplorer input={input} live={preview.value} error={preview.error}
              reference={reference} onReference={setReference} onReset={reset}
              onOptionType={type => invalidate(() => setOptionType(type))}
              onChange={(field, value) => invalidate(() => {
                const setters = { spot: setSpot, strike: setStrike, volatility: setVolatilityPercent, maturityDays: setMaturityDays, marketPrice: setMarketPrice };
                setters[field](value);
              })}/>
          </FocusPanel>
          <FocusPanel view="analyze">
            <div id="bs-full-lab" className="focus-bs__quantitative">
              {preview.value && <BlackScholesLiveAnalysis live={preview.value} reference={reference}/>}
              <div className="focus-bs__run-toolbar">
                <div><h2>Full pricing &amp; IV lab</h2><p className="focus-canvas__lead">Run the contract for signed Greeks, exact scenarios and exportable evidence.</p></div>
                <Button variant="finance" size="lg" className="min-h-[44px]" onClick={run} disabled={busy} data-bs-run="true">
                  <Play className="mr-2 h-4 w-4"/>{busy ? 'Calculating…' : 'Run pricing analysis'}
                </Button>
              </div>
              {error && <Alert variant="destructive" data-bs-error="true"><AlertTriangle className="h-4 w-4"/><AlertTitle>Analysis rejected</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
              {busy && <div className="focus-canvas__toolbar" role="status"><Loader2 className="h-5 w-5 motion-safe:animate-spin text-primary" aria-hidden="true"/>Pricing and binding evidence locally…</div>}
              {result && <div data-bs-results="true" className="space-y-5">
              <section className="bs-desk__result" aria-label="Quote summary">
                <div className="bs-editorial__quote-spread">
                  <div className="bs-desk__quote" data-quote-mode={result.input.quoteMode}>
                    <div>
                      <h2 className="tool-workspace__caption uppercase">{result.input.optionType} · Selected unit price</h2>
                      <p className="bs-desk__price">{formatMoney(result.selected.unitPrice, resultCurrency)}</p>
                    </div>
                    {result.input.quoteMode === 'market_price' && <div className="bs-desk__implied">
                      <p className="tool-workspace__caption uppercase">Implied volatility</p>
                      <p className="bs-desk__price">{formatPercent(result.quote.impliedVolatility, 4)}</p>
                    </div>}
                    {result.selected.limit !== 'regular' && <span className="bs-desk__limit tool-workspace__caption">{result.selected.limit.replaceAll('_', ' ')}</span>}
                </div>
                <dl className="bs-desk__context">
                  <div><dt className="tool-workspace__caption">Portfolio value</dt><dd className="mt-1 font-mono text-sm">{formatMoney(result.selected.portfolioValue, resultCurrency, 2)}</dd></div>
                  <div><dt className="tool-workspace__caption">Effective volatility</dt><dd className="mt-1 font-mono text-sm">{formatPercent(result.quote.impliedVolatility, 4)}</dd></div>
                  <div><dt className="tool-workspace__caption">Put-call parity</dt><dd className={`mt-1 font-mono text-sm ${result.parity.holds ? 'text-emerald-500' : 'text-red-500'}`}>{result.parity.holds ? 'PASS' : 'FAIL'}</dd><dd className="tool-workspace__caption">residual {formatNumber(result.parity.residual, 10)}</dd></div>
                </dl>
                </div>
                <div className="bs-desk__risk-head">
                  <h3>Price sensitivities</h3>
                  <p>Per option · Vega and rho per percentage point · Theta per calendar day</p>
                </div>
                <dl className="bs-desk__metrics">
                  {Object.entries(result.selected.greeks).map(([greek, value]) => <div key={greek}>
                    <dt className="tool-workspace__caption capitalize">{greek}</dt>
                    <dd>{formatNumber(value as number, 6)}</dd>
                  </div>)}
                </dl>
              </section>
              <Tabs value={analysisTab} onValueChange={setAnalysisTab}>
                <TabsList className="bs-desk__tabs flex h-auto w-full"><TabsTrigger value="prices">Call & put</TabsTrigger><TabsTrigger value="greeks">Greeks</TabsTrigger><TabsTrigger value="scenarios">Scenarios</TabsTrigger><TabsTrigger value="sensitivities">Sensitivities</TabsTrigger></TabsList>
                <TabsContent value="prices" className="bs-desk__analysis">
                  <div className="bs-editorial__analysis-spread">
                    <figure className="bs-editorial__figure" aria-labelledby="bs-spot-figure-title">
                      <figcaption>
                        <strong id="bs-spot-figure-title">Position value as spot moves</strong>
                        <p>Signed portfolio value · {resultCurrency}</p>
                      </figcaption>
                      {sensitivityPlot('spot')}
                      <p className="bs-editorial__axis-note">Spot ({resultCurrency}) · dashed line: base spot</p>
                    </figure>
                    <section className="bs-editorial__comparison">
                    <h3 className="bs-editorial__comparison-heading">European call and put</h3>
                    <Table className="bs-desk__comparison" aria-label="European option price comparison">
                      <TableHeader><TableRow>
                        <TableHead scope="col">Contract</TableHead>
                        <TableHead scope="col" className="text-right">Unit price</TableHead>
                        <TableHead scope="col" className="text-right">Signed position value</TableHead>
                      </TableRow></TableHeader>
                      <TableBody>{[result.call, result.put].map((option: typeof result.call) => {
                        const selected = option.type === result.input.optionType;
                        return <TableRow key={option.type} data-selected={selected}>
                          <th scope="row">
                            {option.type === 'call' ? 'European Call' : 'European Put'}
                            {selected && <small>Selected</small>}
                          </th>
                          <TableCell className="text-right font-mono">{formatMoney(option.unitPrice, resultCurrency)}</TableCell>
                          <TableCell className="text-right font-mono">{formatMoney(option.portfolioValue, resultCurrency, 2)}</TableCell>
                        </TableRow>;
                      })}</TableBody>
                    </Table>
                    </section>
                  </div>
                  {result.quote.solver && <Alert className="bs-desk__note border-emerald-500/30">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <AlertTitle>Strict implied volatility converged</AlertTitle>
                    <AlertDescription>{result.quote.solver.method.replaceAll('_', ' ')} · {result.quote.solver.iterations} iterations · residual {formatNumber(result.quote.solver.residual, 12)}.</AlertDescription>
                  </Alert>}
                </TabsContent>
                <TabsContent value="greeks" className="bs-desk__analysis"><h3 className="font-semibold">Selected option Greeks</h3><p className="mt-1 text-xs text-muted-foreground">Unit and signed portfolio exposure. Vega and rho are per 1 percentage point; theta is per calendar day.</p><div className="bs-desk__table"><Table><TableHeader><TableRow><TableHead>Greek</TableHead><TableHead>Unit convention</TableHead><TableHead className="text-right">Unit</TableHead><TableHead className="text-right">Portfolio</TableHead></TableRow></TableHeader><TableBody>{Object.entries(result.selected.greeks).map(([greek, value]) => <TableRow key={greek}><TableCell className="capitalize font-medium">{greek}</TableCell><TableCell className="text-xs text-muted-foreground">{result.conventions[greek]}</TableCell><TableCell className="text-right font-mono">{formatNumber(value as number, 8)}</TableCell><TableCell className="text-right font-mono">{formatNumber(result.selected.portfolioGreeks[greek], 6)}</TableCell></TableRow>)}</TableBody></Table></div></TabsContent>
                <TabsContent value="scenarios" className="bs-desk__analysis"><h3 className="font-semibold">Exact one-factor shocks</h3><p className="mt-1 text-xs text-muted-foreground">Every row reprices the selected option; unshocked factors stay at base, volatility floors explicitly at zero and time floors explicitly at expiry.</p><div className="bs-desk__table"><Table><TableHeader><TableRow><TableHead>Scenario</TableHead><TableHead className="text-right">Spot</TableHead><TableHead className="text-right">Vol</TableHead><TableHead className="text-right">T years</TableHead><TableHead className="text-right">Unit price</TableHead><TableHead className="text-right">Portfolio P&amp;L</TableHead></TableRow></TableHeader><TableBody>{result.scenarios.map((row: any) => <TableRow key={row.scenario}><TableCell className="font-medium">{row.scenario.replaceAll('_', ' ')}</TableCell><TableCell className="text-right font-mono">{formatNumber(row.spot, 4)}</TableCell><TableCell className="text-right font-mono">{formatPercent(row.volatility, 2)}</TableCell><TableCell className="text-right font-mono">{formatNumber(row.maturityYears, 6)}</TableCell><TableCell className="text-right font-mono">{formatNumber(row.unitPrice, 6)}</TableCell><TableCell className={`text-right font-mono ${row.pnl >= 0 ? 'text-emerald-500' : 'text-red-500'}`}>{formatMoney(row.pnl, resultCurrency, 2)}</TableCell></TableRow>)}</TableBody></Table></div></TabsContent>
                <TabsContent value="sensitivities" className="bs-desk__analysis">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold">Position sensitivity</h3>
                      <p className="mt-1 text-xs text-muted-foreground">21 canonical points. Signed portfolio value uses quantity × multiplier × position.</p>
                    </div>
                    <select aria-label="BS sensitivity axis" className={`${selectClassName} w-48`} value={sensitivityAxis} onChange={(event) => setSensitivityAxis(event.target.value as SensitivityAxis)}>
                      <option value="spot">Spot 60%–140%</option>
                      <option value="volatility">Volatility ±10 pts</option>
                      <option value="maturity">Maturity horizon</option>
                    </select>
                  </div>
                  <figure className="bs-editorial__figure bs-editorial__detailed-figure">
                    <figcaption className="tool-workspace__caption">Signed portfolio value · {resultCurrency}</figcaption>
                    {sensitivityPlot(sensitivityAxis)}
                    <p className="bs-editorial__axis-note">{{ spot: `Spot (${resultCurrency})`, volatility: 'Volatility (%)', maturity: 'Maturity (years)' }[sensitivityAxis]} · dashed line: base assumption</p>
                  </figure>
                </TabsContent>
              </Tabs>
            </div>}
              {result && <section className="bs-desk__related" data-bs-next-steps="true">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-semibold">Continue from this analysis</h3><p className="mt-1 text-xs text-muted-foreground">Turn the free European benchmark into a strategy, a simulation or a richer volatility workflow.</p></div>
                  <Button asChild size="sm" variant="ghost"><Link to="/courses/black-scholes">Review the free course<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                </div>
                <div className="bs-desk__related-links">
                  <div className="bs-desk__related-group"><Badge variant="secondary">Starter</Badge><p className="mt-2 text-sm font-medium">Move from one option to portfolio decisions</p><p className="mt-1 text-xs text-muted-foreground">Build exact terminal payoffs or simulate path-dependent pricing and P/L risk.</p><div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm" variant="ghost"><Link to="/tools/payoff">Payoff Strategy</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/mc">Monte Carlo</Link></Button></div></div>
                  <div className="bs-desk__related-group"><Badge>Student</Badge><p className="mt-2 text-sm font-medium">Go beyond the closed-form assumptions</p><p className="mt-1 text-xs text-muted-foreground">Inspect American exercise, calibrate models and audit the implied-volatility surface.</p><div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm" variant="ghost"><Link to="/tools/binomial">American CRR</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/calib">Calibration</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/volsurface">Vol Surface</Link></Button></div></div>
                </div>
              </section>}
            </div>
          </FocusPanel>
          <FocusPanel view="evidence">
            <div className="focus-bs__model">
              <h2>The model behind the number.</h2>
              <p className="focus-canvas__lead">European Black–Scholes–Merton under the risk-neutral measure. Rates and dividends are continuously compounded. ACT/365F converts calendar days to years.</p>
              <p className="focus-bs__equation">C = S e<sup>−qT</sup> N(d₁) − K e<sup>−rT</sup> N(d₂)</p>
              <p className="focus-bs__equation">P = K e<sup>−rT</sup> N(−d₂) − S e<sup>−qT</sup> N(−d₁)</p>
              <p className="focus-canvas__lead">The model assumes constant volatility and rates. Early exercise, smile, jumps, transaction costs and liquidity are outside this model.</p>
              <ToolMethodology/>
              {result ? <div className="space-y-4">
                <Alert className="border-emerald-500/30"><CheckCircle2 className="h-4 w-4 text-emerald-500"/><AlertTitle>Input-bound output</AlertTitle><AlertDescription>SHA-256 identifies the exact normalized input of this worker run. Scenarios are exact one-factor repricings.</AlertDescription></Alert>
                <section className="bs-desk__evidence" aria-label="Run evidence and exports">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">Canonical analysis</h2><Badge variant="secondary">{result.input.optionType.toUpperCase()}</Badge><Badge variant="outline">Engine {result.engineVersion}</Badge>{result.selected.limit !== 'regular' && <Badge variant="outline">{result.selected.limit.replaceAll('_', ' ')}</Badge>}</div><p className="mt-1 break-all font-mono text-xs text-muted-foreground">SHA-256 {result.analysisId}</p></div>
                  <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-${result.analysisId.slice(0, 10)}.json`, buildBlackScholesJson(result), 'application/json')}><FileJson className="mr-2 h-4 w-4" />JSON</Button><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-scenarios-${result.analysisId.slice(0, 10)}.csv`, buildBlackScholesScenarioCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Scenarios CSV</Button><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-sensitivities-${result.analysisId.slice(0, 10)}.csv`, buildBlackScholesSensitivityCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Sensitivities CSV</Button></div>
                </div>
              </section>
              <p className="text-xs text-muted-foreground">Boundary policy: volatility sensitivities are clipped to [0%, 500%], maturity is floored at expiry, and the zero-volatility forward-ATM kink uses the declared symmetric half-Greek convention shown in Model &amp; evidence.</p>
              </div> : <p className="focus-canvas__status">A successful run in Analyze unlocks JSON and CSV evidence for this contract.</p>}
              <details id="bs-session-history" ref={sessionHistory} className="tool-workspace__methodology">
          <summary>History · {history.length} successful session {history.length === 1 ? 'run' : 'runs'}</summary>
          <section className="bs-desk__history" data-bs-history="true"><div className="flex items-center justify-between"><h3 className="font-semibold">Successful session runs</h3><Button size="sm" variant="ghost" onClick={() => setHistory([])}><RotateCcw className="mr-2 h-4 w-4" />Clear</Button></div>{history.length ? <div className="mt-3 space-y-2">{history.map((item) => <div key={`${item.run}-${item.analysisId}`} className="bs-desk__history-row"><div className="flex justify-between gap-2"><span className="font-mono">Run {item.run} · {item.optionType.toUpperCase()} · {item.quoteMode}</span><span className="font-mono text-muted-foreground">{item.analysisId.slice(0, 10)}</span></div><p className="mt-1 text-muted-foreground">{formatMoney(item.unitPrice, item.currency)} · IV {formatPercent(item.impliedVolatility, 4)}</p></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">No successful run in this browser session.</p>}</section>
        </details>
            </div>
          </FocusPanel>
        </FocusCanvas>
        <div className="focus-bs__footer"><Badge variant="outline">Free</Badge><span>Canonical engine {BLACK_SCHOLES_ENGINE_VERSION} · local computation · no live market feed</span></div>
      </div>
    </ToolPageLayout>
  );
};
export default BlackScholesLab;
