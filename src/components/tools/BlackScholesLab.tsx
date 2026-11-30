import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, Download, FileJson, Loader2, Play, RotateCcw, ShieldCheck } from 'lucide-react';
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
import ToolPageLayout from './ToolPageLayout';
import { readInterviewToolContext } from '@/lib/interviewToolContext.mjs';
import './BlackScholesEditorial.css';
import BlackScholesExplorer from './BlackScholesExplorer';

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
  const customMarket = currency !== 'USD' || riskFreeRatePercent !== 5 || dividendYieldPercent !== 0;
  const positioned = position !== 'long' || quantity !== 1 || multiplier !== 100;
  const customShocks = spotShockPercent !== 10 || volShockPointsPercent !== 5 || daysShock !== 30;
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

  return (
    <ToolPageLayout
      title="Black-Scholes Pricing & IV Lab"
      metaDescription="Price European calls and puts, invert strict implied volatility, inspect signed Greeks and scenarios, and export SHA-bound evidence."
      headline="Black-Scholes Pricing & IV Lab"
      valueProp="Price a European option and explain its risks."
      workspaceActions={<a href="#bs-session-history" onClick={() => {
        if (sessionHistory.current) sessionHistory.current.open = true;
      }}>History</a>}
      supportingText="Run the canonical European Black-Scholes-Merton engine with continuous rates and dividend yield. Every successful analysis is computed locally in a worker, bound to its normalized inputs by SHA-256, and exportable as JSON plus scenario and sensitivity CSV evidence."
      trustSignals={[`Canonical engine ${BLACK_SCHOLES_ENGINE_VERSION}`, 'Strict IV bounds', 'T=0 and σ=0 limits', 'ACT/365F', 'Anonymous & free', 'JSON + 2 CSV exports']}
    >
      <div data-black-scholes-lab="true" className="bs-editorial space-y-6">
        <div className="bs-editorial__access"><Badge variant="outline">Free</Badge><span>Explore locally · no market feed</span></div>
        <BlackScholesExplorer input={input} onChange={(field, value) => invalidate(() => {
          if (field === 'spot') setSpot(value);
          if (field === 'volatility') setVolatilityPercent(value);
          if (field === 'maturityDays') setMaturityDays(value);
        })}/>
        <div id="bs-full-lab" className="bs-editorial__full-heading"><h2>Full pricing &amp; IV lab</h2><p>Contract, signed position, exact scenarios and exportable evidence.</p></div>
        <div className="bs-desk__grid">
          <section className="bs-desk__parameters" aria-label="Market and contract parameters">
            <div className="bs-editorial__ticket">
              <div className="bs-editorial__ticket-head"><h2>Market &amp; contract</h2><span className="tool-workspace__caption">European</span></div>
              <div className="bs-desk__mode" role="group" aria-label="Quote objective">
                <div className="bs-desk__mode-buttons">
                  <Button size="sm" variant={quoteMode === 'volatility' ? 'secondary' : 'ghost'} aria-pressed={quoteMode === 'volatility'} onClick={() => invalidate(() => setQuoteMode('volatility'))}>Price</Button>
                  <Button size="sm" variant={quoteMode === 'market_price' ? 'secondary' : 'ghost'} aria-pressed={quoteMode === 'market_price'} onClick={() => invalidate(() => setQuoteMode('market_price'))}>Implied vol</Button>
                </div>
                <p className="bs-desk__mode-description">{quoteMode === 'volatility' ? 'Price from declared volatility' : 'Implied volatility from observed option price'}</p>
              </div>
              <div className="bs-editorial__quote-fields">
                <PricingTicketField label="Option">
                  <select aria-label="BS option type" className={selectClassName} value={optionType} onChange={(event) => invalidate(() => setOptionType(event.target.value as OptionType))}>
                    <option value="call">Call</option>
                    <option value="put">Put</option>
                  </select>
                </PricingTicketField>
                <PricingTicketField label="Spot" unit={currency}>
                  <ToolInput aria-label="BS spot" type="number" min="0.00000001" value={spot} onChange={(event) => invalidate(() => setSpot(Number(event.target.value)))} />
                </PricingTicketField>
                <PricingTicketField label="Strike" unit={currency}>
                  <ToolInput aria-label="BS strike" type="number" min="0.00000001" value={strike} onChange={(event) => invalidate(() => setStrike(Number(event.target.value)))} />
                </PricingTicketField>
                <PricingTicketField label="Maturity" unit="days">
                  <ToolInput aria-label="BS maturity days" type="number" min="0" max="10950" value={maturityDays} onChange={(event) => invalidate(() => setMaturityDays(Number(event.target.value)))} />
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
              </div>
            </div>
            <Button variant="finance" size="lg" className="bs-desk__run min-h-[44px] w-full" onClick={run} disabled={busy} data-bs-run="true"><Play className="mr-2 h-4 w-4" />{busy ? 'Calculating…' : 'Run pricing analysis'}</Button>
            <details>
              <summary><span>Rates and conventions <small>r {riskFreeRatePercent}% · q {dividendYieldPercent}% · ACT/365F</small></span>{customMarket && <span className="text-primary">Modified</span>}</summary>
              <div className="grid grid-cols-2 gap-3 pb-2">
                <label className="space-y-1.5 text-xs text-muted-foreground">Currency<ToolInput aria-label="BS currency" maxLength={3} value={currency} onChange={(event) => invalidate(() => setCurrency(event.target.value.toUpperCase()))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Day-count<ToolInput value="ACT/365F" readOnly aria-label="BS day count" /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Risk-free r (%)<ToolInput aria-label="BS risk-free rate" type="number" step="0.1" value={riskFreeRatePercent} onChange={(event) => invalidate(() => setRiskFreeRatePercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Dividend q (%)<ToolInput aria-label="BS dividend yield" type="number" step="0.1" value={dividendYieldPercent} onChange={(event) => invalidate(() => setDividendYieldPercent(Number(event.target.value)))} /></label>
              </div>
              <p className="pb-2 text-xs text-muted-foreground">Rates and dividend yield are continuously compounded. Maturity is converted exactly as days ÷ 365. IV inversion rejects prices outside no-arbitrage and engine bounds.</p>
            </details>

            <details>
              <summary><span>Position settings</span>{positioned && <span className="text-primary">Modified</span>}</summary>
              <div className="grid grid-cols-2 gap-3 pb-2">
                <label className="space-y-1.5 text-xs text-muted-foreground">Position<select aria-label="BS position" className={selectClassName} value={position} onChange={(event) => invalidate(() => setPosition(event.target.value as Position))}><option value="long">Long</option><option value="short">Short</option></select></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Quantity<ToolInput aria-label="BS quantity" type="number" min="1" step="1" value={quantity} onChange={(event) => invalidate(() => setQuantity(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Multiplier<ToolInput aria-label="BS multiplier" type="number" min="0.00000001" value={multiplier} onChange={(event) => invalidate(() => setMultiplier(Number(event.target.value)))} /></label>
              </div>
            </details>
            <details>
              <summary><span>Exact shocks</span>{customShocks && <span className="text-primary">Modified</span>}</summary>
              <div className="grid grid-cols-2 gap-3 pb-2">
                <label className="space-y-1.5 text-xs text-muted-foreground">Spot shock ± (%)<ToolInput aria-label="BS spot shock" type="number" min="0" max="95" step="0.1" value={spotShockPercent} onChange={(event) => invalidate(() => setSpotShockPercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Vol shock ± (pts)<ToolInput aria-label="BS volatility shock" type="number" min="0" max="500" step="0.1" value={volShockPointsPercent} onChange={(event) => invalidate(() => setVolShockPointsPercent(Number(event.target.value)))} /></label>
                <label className="space-y-1.5 text-xs text-muted-foreground">Time forward (days)<ToolInput aria-label="BS days shock" type="number" min="0" max="10950" step="1" value={daysShock} onChange={(event) => invalidate(() => setDaysShock(Number(event.target.value)))} /></label>
              </div>
            </details>
            {error && <Alert variant="destructive" className="mt-3" data-bs-error="true"><AlertTriangle className="h-4 w-4" /><AlertTitle>Analysis rejected</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
          </section>

          <section className="bs-desk__stage" aria-label="Pricing result" aria-busy={busy}>
            {!result && !busy && <div className="bs-desk__status bs-editorial__ready">
              <div className="bs-editorial__status-label tool-workspace__caption"><ShieldCheck size={15} aria-hidden="true" />Pricing result</div>
              <h2>One canonical price, <em>fully auditable</em></h2>
              <p>Run the contract to reconcile call, put, parity, signed portfolio Greeks and exact spot, volatility and time shocks.</p>
            </div>}
            {busy && <div className="bs-desk__status" role="status"><Loader2 className="h-6 w-6 motion-safe:animate-spin text-primary" aria-hidden="true" /><p className="mt-3 text-sm text-muted-foreground">Pricing and binding evidence locally…</p></div>}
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
              <Tabs defaultValue="prices" onValueChange={(value) => {
                if (value === 'audit' && sessionHistory.current) sessionHistory.current.open = true;
              }}>
                <TabsList className="bs-desk__tabs flex h-auto w-full"><TabsTrigger value="prices">Call & put</TabsTrigger><TabsTrigger value="greeks">Greeks</TabsTrigger><TabsTrigger value="scenarios">Scenarios</TabsTrigger><TabsTrigger value="sensitivities">Sensitivities</TabsTrigger><TabsTrigger value="audit">Audit</TabsTrigger></TabsList>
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
                <TabsContent value="audit" className="bs-desk__analysis">
                  <h3>Conventions &amp; evidence</h3>
                  <Alert className="bs-desk__note border-emerald-500/30">
                    <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                    <AlertTitle>Input-bound output</AlertTitle>
                    <AlertDescription>The SHA-256 identifier is computed from the exact normalized input contract before pricing.</AlertDescription>
                  </Alert>
                  <div className="bs-desk__prose">
                    <p>European exercise · risk-neutral Q · continuously compounded rates and continuous dividend yield.</p>
                    <p>Day-count: {result.conventions.dayCount}. Inputs are supplied for education. The calculation uses no live market feed.</p>
                    <ul className="list-disc space-y-1 pl-5">
                      <li>Constant volatility and rates.</li>
                      <li>The model excludes smile, jumps, liquidity, transaction costs and early exercise.</li>
                      <li>Scenario shocks are exact one-factor repricings.</li>
                    </ul>
                  </div>
                </TabsContent>
              </Tabs>
              <section className="bs-desk__evidence" aria-label="Run evidence and exports">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">Canonical analysis</h2><Badge variant="secondary">{result.input.optionType.toUpperCase()}</Badge><Badge variant="outline">Engine {result.engineVersion}</Badge>{result.selected.limit !== 'regular' && <Badge variant="outline">{result.selected.limit.replaceAll('_', ' ')}</Badge>}</div><p className="mt-1 break-all font-mono text-xs text-muted-foreground">SHA-256 {result.analysisId}</p></div>
                  <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-${result.analysisId.slice(0, 10)}.json`, buildBlackScholesJson(result), 'application/json')}><FileJson className="mr-2 h-4 w-4" />JSON</Button><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-scenarios-${result.analysisId.slice(0, 10)}.csv`, buildBlackScholesScenarioCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Scenarios CSV</Button><Button size="sm" variant="outline" onClick={() => downloadTextFile(`tpl-bs-sensitivities-${result.analysisId.slice(0, 10)}.csv`, buildBlackScholesSensitivityCsv(result), 'text/csv')}><Download className="mr-2 h-4 w-4" />Sensitivities CSV</Button></div>
                </div>
              </section>
              <p className="text-xs text-muted-foreground">Boundary policy: volatility sensitivities are clipped to [0%, 500%], maturity is floored at expiry, and the zero-volatility forward-ATM kink uses the declared symmetric half-Greek convention shown in Audit.</p>
              <section className="bs-desk__related" data-bs-next-steps="true">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h3 className="font-semibold">Continue from this analysis</h3><p className="mt-1 text-xs text-muted-foreground">Turn the free European benchmark into a strategy, a simulation or a richer volatility workflow.</p></div>
                  <Button asChild size="sm" variant="ghost"><Link to="/courses/black-scholes">Review the free course<ArrowRight className="ml-2 h-4 w-4" /></Link></Button>
                </div>
                <div className="bs-desk__related-links">
                  <div className="bs-desk__related-group"><Badge variant="secondary">Starter</Badge><p className="mt-2 text-sm font-medium">Move from one option to portfolio decisions</p><p className="mt-1 text-xs text-muted-foreground">Build exact terminal payoffs or simulate path-dependent pricing and P/L risk.</p><div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm" variant="ghost"><Link to="/tools/payoff">Payoff Strategy</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/mc">Monte Carlo</Link></Button></div></div>
                  <div className="bs-desk__related-group"><Badge>Student</Badge><p className="mt-2 text-sm font-medium">Go beyond the closed-form assumptions</p><p className="mt-1 text-xs text-muted-foreground">Inspect American exercise, calibrate models and audit the implied-volatility surface.</p><div className="mt-3 flex flex-wrap gap-2"><Button asChild size="sm" variant="ghost"><Link to="/tools/binomial">American CRR</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/calib">Calibration</Link></Button><Button asChild size="sm" variant="ghost"><Link to="/tools/volsurface">Vol Surface</Link></Button></div></div>
                </div>
              </section>
            </div>}
          </section>
        </div>
        <details id="bs-session-history" ref={sessionHistory} className="tool-workspace__methodology">
          <summary>History · {history.length} successful session {history.length === 1 ? 'run' : 'runs'}</summary>
          <section className="bs-desk__history" data-bs-history="true"><div className="flex items-center justify-between"><h3 className="font-semibold">Successful session runs</h3><Button size="sm" variant="ghost" onClick={() => setHistory([])}><RotateCcw className="mr-2 h-4 w-4" />Clear</Button></div>{history.length ? <div className="mt-3 space-y-2">{history.map((item) => <div key={`${item.run}-${item.analysisId}`} className="bs-desk__history-row"><div className="flex justify-between gap-2"><span className="font-mono">Run {item.run} · {item.optionType.toUpperCase()} · {item.quoteMode}</span><span className="font-mono text-muted-foreground">{item.analysisId.slice(0, 10)}</span></div><p className="mt-1 text-muted-foreground">{formatMoney(item.unitPrice, item.currency)} · IV {formatPercent(item.impliedVolatility, 4)}</p></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">No successful run in this browser session.</p>}</section>
        </details>
      </div>
    </ToolPageLayout>
  );
};

export default BlackScholesLab;
