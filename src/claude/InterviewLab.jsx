import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, BarChart3, Check, CheckCircle2, ChevronLeft, Download, Layers3, Lightbulb, PanelRightOpen, RotateCcw, Target, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { getPracticeApiBase } from './practiceEngine';
import { interviewAuthLink } from '../lib/interviewNavigation.mjs';
import InterviewCaseAnswer from './InterviewCaseAnswer';
import InterviewCaseSurface from './InterviewCaseSurface';
import './interviewLab.css';
const InterviewPortability=React.lazy(()=>import('./InterviewPortability'));
const InterviewDeskTools = React.lazy(() => import('./InterviewDeskTools'));

const taskLink = (task) => `/interview/${encodeURIComponent(task?.case_id || task?.id || 'call-quote')}?variant=${task?.variant === 'transfer' ? 'transfer' : 'primary'}`;
const format = (value) => typeof value === 'number' ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 }).format(value) : String(value ?? '');
const makeId = () => crypto.randomUUID();
const emptyMetrics = { cases_attempted: 0, numerical_passes: 0, transfer_passes: 0, reasoning_reviews: 0, active_seconds: 0 };
const desks = {
  'equity-derivatives': { name: 'Equity Derivatives', description: 'Quote vanilla options and explain how dividends, time and funding affect the price.' },
  rates: { name: 'Rates', description: 'Work from cash flows and yields. Explain the impact of a change in rates.' },
  'market-risk': { name: 'Market Risk', description: 'Size a hedge, assess shocks and explain the risk that remains.' },
  'quant-foundations': { name: 'Quant Foundations', description: 'Practise the quantitative methods used across desks.' },
};
const caseDesks = {
  'call-quote': 'equity-derivatives',
  'dividend-parity': 'equity-derivatives',
  'time-rates': 'equity-derivatives',
  'quote-memo': 'equity-derivatives',
  'rates-zero': 'rates',
  'delta-hedge': 'market-risk',
  'gamma-vega': 'market-risk',
  'risk-var': 'market-risk',
};
const deskOf = item => Object.hasOwn(desks, item?.desk) ? item.desk : caseDesks[item?.case_id || item?.id] || 'quant-foundations';
const generatorLink = desk => `/exercises${desk ? `?desk=${desk}` : ''}#exercise-generator`;
const caseNumber = number => String(number).padStart(2, '0');

function DeskCatalogue({ cases, attempts, signedIn }) {
  const groups = Object.entries(desks).map(([id, desk]) => ({
    ...desk, id, cases: cases.filter(item => deskOf(item) === id),
  })).filter(group => group.cases.length);

  return (
    <section className="il-desk-library" aria-labelledby="il-library-title">
      <div className="il-library-head">
        <h2 id="il-library-title">Browse the desks</h2>
        <nav aria-label="Interview desks">
          {groups.map(group => <a key={group.id} href={`#interview-desk-${group.id}`}>{group.name}</a>)}
        </nav>
      </div>
      {groups.map(group => (
        <section key={group.id} className="il-desk-group" id={`interview-desk-${group.id}`} aria-labelledby={`il-desk-label-${group.id}`}>
          <header>
            <h3 id={`il-desk-label-${group.id}`}>{group.name}</h3>
            <p>{group.description}</p>
            <Link className="il-generate-link" to={generatorLink(group.id)}>Create a case for {group.name} <ArrowRight size={14} aria-hidden="true"/></Link>
          </header>
          <ul className="il-desk-list">
            {group.cases.map(item => {
              const history = attempts.filter(attempt => attempt.case_id === item.id);
              const passed = history.some(attempt => attempt.numerical_pass && attempt.independent);
              const transferred = history.some(attempt => attempt.variant === 'transfer' && attempt.numerical_pass && attempt.independent);
              const status = transferred ? 'Transfer check passed' : passed ? 'Calculation passed' : history.length ? 'Attempt recorded'
                : item.public_preview ? 'Free preview' : signedIn ? 'Ready to practise' : 'Verified account required';
              return (
                <li key={item.id}>
                  <Link className="il-path-row" to={taskLink(item)} aria-labelledby={`il-case-name-${item.id}`} aria-describedby={`il-case-summary-${item.id} il-case-status-${item.id}`}>
                    <div className="il-desk-case-text">
                      <span className="il-desk-case-skill">{item.skill}</span>
                      <h4 id={`il-case-name-${item.id}`}>{item.title}</h4>
                      <p id={`il-case-summary-${item.id}`}>{item.summary}</p>
                    </div>
                    <div className="il-desk-case-meta" id={`il-case-status-${item.id}`}>
                      <span>{item.minutes} min</span>
                      <span>{status}</span>
                    </div>
                    {passed ? <CheckCircle2 size={17} aria-hidden="true"/> : <ArrowRight size={17} aria-hidden="true"/>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </section>
  );
}

const briefEmphasis = /(\bEuropean (?:call|put)(?: option)?\b|\b(?:USD|EUR|GBP|JPY|CHF)\s+\d(?:[\d.,]*\d)?\b|\b(?:one|two|three|four|five|ten)-year\b|\b\d+(?:[.,]\d+)?\s?%)/gi;

function DeskBrief({ task, reviewing, signedIn }) {
  const ticket = task.ticket;
  const option = Boolean(ticket?.optionType);
  const inputs = option ? [
    { label: 'Spot', symbol: 'S₀', value: format(ticket.spot), unit: ticket.currency },
    { label: 'Strike', symbol: 'K', value: format(ticket.strike), unit: ticket.currency },
    { label: 'Annual volatility', symbol: 'σ', value: format(100 * ticket.volatility) + '%' },
    { label: 'Maturity', symbol: 'T', value: format(ticket.maturityYears) + (ticket.maturityYears === 1 ? ' year' : ' years') },
    { label: 'Risk-free rate', symbol: 'r', value: format(100 * ticket.riskFreeRate) + '%' },
    { label: 'Dividend yield', symbol: 'q', value: format(100 * ticket.dividendYield) + '%' },
  ] : task.ticket_fields || [];
  const model = option ? 'Black–Scholes (European ' + ticket.optionType + ')'
    : { 'rates-zero': 'Zero-coupon discounting', 'risk-var': 'Delta-normal VaR' }[task.id];
  const [opening, ...sentences] = (task.brief || '').split(/(?<=[.!?])\s+(?=[A-Z])/);
  const paragraphs = [opening, sentences.join(' ')].filter(Boolean);

  return (
    <section id="il-ticket-content" className="il-desk-brief" aria-labelledby="il-desk-brief-title">
      <h2 id="il-desk-brief-title">Desk Brief</h2>
      <div className="il-desk-brief-layout" data-has-inputs={inputs.length > 0}>
        <section className="il-desk-brief-story" aria-labelledby="il-desk-brief-assignment">
          <h3 id="il-desk-brief-assignment" className="il-sr-only">Your assignment</h3>
          {paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph.split(briefEmphasis).map((part, index) => index % 2 ? <mark key={index}>{part}</mark> : part)}</p>
          ))}
        </section>
        {inputs.length > 0 && <section className="il-brief-assumptions" aria-labelledby="il-brief-assumptions-title">
          <h3 id="il-brief-assumptions-title">Model assumptions</h3>
          <dl className={option ? 'il-brief-equations' : 'il-brief-values'}>
            {inputs.map(({ label, symbol, value, unit }) => (
              <div key={label}>
                <dt>{symbol ? <><span className="il-sr-only">{label}</span><var aria-hidden="true">{symbol}</var><span aria-hidden="true">=</span></> : label}</dt>
                <dd>{value}{unit && <span className={symbol ? 'il-sr-only' : undefined}> {unit}</span>}</dd>
              </div>
            ))}
          </dl>
          {model && <p className="il-brief-model"><span>Model</span>{model}{option && ticket.currency && <small>{ticket.currency}</small>}</p>}
        </section>}
      </div>
      <div className="il-brief-notes">
        <details>
          <summary>Conventions and model assumptions</summary>
          <ul>
            {ticket?.optionType && <li>European {ticket.optionType} · {ticket.position || 'long'} · {format(ticket.quantity)} × {format(ticket.multiplier)} units · ACT/365F. Rates and dividend yield are continuously compounded.</li>}
            {(task.assumptions || []).map(line => <li key={line}>{line}</li>)}
            {ticket?.shocks && <li>Calculator scenarios: spot ±{format(ticket.shocks.spotPct)}%, volatility ±{format(ticket.shocks.volPoints)} percentage points, and {format(ticket.shocks.days)} days forward. Use the direction requested in the brief.</li>}
          </ul>
        </details>
        <details>
          <summary><h2>What this tests</h2></summary>
          <p>{task.concept_note}</p>
        </details>
        <a className="il-case-skip" href="#il-answer">{reviewing ? 'Go to the correction' : 'Go to your answer'}</a>
        {!signedIn && <span className="il-preview-note">Free preview · sign in to save results.</span>}
      </div>
    </section>
  );
}

function CaseHeading({ task, cases, caseOrder }) {
  const quote = task.id === 'call-quote';
  const quoteType = task.ticket?.optionType === 'put' ? 'put' : 'call';
  const caseTitle = quote ? <>Price a European <em>{quoteType}.</em></> : task.title;
  return (
    <header className="il-case-heading il-case-intro" data-case={task.id} data-variant={task.variant}>
      <div className="il-case-index">
        <div className="il-case-crumb"><Link to="/interview">Interview Lab</Link><span aria-hidden="true">/</span><span>{desks[deskOf(task)].name}</span></div>
        {caseOrder && <nav className="il-case-position" aria-label="Interview case navigation">
          <span>{caseNumber(caseOrder)} / {caseNumber(cases.length)}</span>
          {cases.map(item => <Link key={item.id} to={taskLink(item.id === task.id ? task : item)} title={item.title} aria-label={item.title}
            aria-current={item.id === task.id ? 'location' : undefined}/>)}
        </nav>}
      </div>
      <div className="il-case-brief">
        {task.ticket?.optionType && <InterviewCaseSurface/>}
        <div className="il-case-brief-copy">
          <div className="il-case-emblem">{caseOrder ? `Case ${caseNumber(caseOrder)} · ` : ''}{task.skill}{task.variant === 'transfer' && ' · Transfer'}</div>
          <h1>{caseTitle}</h1>
        </div>
      </div>
    </header>
  );
}

const dockedToolsQuery = '(min-width: 1180px)';

function showDeskTools(dialog, docked) {
  if (docked) dialog.show();
  else dialog.showModal();
}

function CaseWorkArea({ task, owner, reviewing, cases, caseOrder, signedIn, children }) {
  const { hash } = useLocation();
  const [toolsState, setToolsState] = useState('unopened');
  const dialogRef = useRef(null);
  const launcherRef = useRef(null);
  const storageKey = `tpl.interview.tools.v1:${owner}:${task.id}:${task.variant}`;
  const toolDesk = task.ticket?.optionType ? 'equity-derivatives' : deskOf(task);

  const openTools = useCallback(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    showDeskTools(dialog, window.matchMedia(dockedToolsQuery).matches);
    setToolsState('open');
  }, []);

  useLayoutEffect(() => {
    if (!window.matchMedia(dockedToolsQuery).matches) return;
    // Open the wide side panel without stealing focus from the case on entry.
    dialogRef.current.open = true;
    setToolsState('open');
  }, []);

  useEffect(() => {
    if (hash !== '#il-desk-tools') return;
    const frame = requestAnimationFrame(openTools);
    return () => cancelAnimationFrame(frame);
  }, [hash, openTools]);

  useEffect(() => {
    const query = window.matchMedia(dockedToolsQuery);
    const updateMode = ({ matches }) => {
      const dialog = dialogRef.current;
      if (!dialog.open) return;
      const focused = dialog.contains(document.activeElement) ? document.activeElement : null;
      dialog.close();
      showDeskTools(dialog, matches);
      focused?.focus({ preventScroll: true });
    };
    query.addEventListener('change', updateMode);
    return () => query.removeEventListener('change', updateMode);
  }, []);

  return (
    <div className="il-answer-workspace" data-deliverable={task.id === 'quote-memo' ? 'memo' : 'calculation'}>
      <div className="il-case-worksheet">
        <CaseHeading task={task} cases={cases} caseOrder={caseOrder}/>
        <DeskBrief task={task} reviewing={reviewing} signedIn={signedIn}/>
        <section className="il-task-main" id="il-answer" aria-labelledby="il-answer-title" tabIndex={-1}>
          <div className="il-worksheet-toolbar">
            <h2 id="il-answer-title"><Layers3 size={30} aria-hidden="true"/>{reviewing ? 'Your correction' : 'Your analysis'}</h2>
            <button type="button" ref={launcherRef} className="il-tools-toggle" aria-label="Use the desk tools" aria-haspopup="dialog" aria-controls="il-desk-tools" aria-expanded={toolsState === 'open'} onClick={() => {
              if (dialogRef.current.open) dialogRef.current.close();
              else openTools();
            }}>
              <PanelRightOpen size={16} aria-hidden="true"/> Desk tools
            </button>
          </div>
          {children}
          <div className="il-case-related">
            {reviewing && <details className="il-desk-hints">
              <summary><Lightbulb size={15} aria-hidden="true"/> Hints for this case</summary>
              <ol>{(task.hints || []).map(hint => <li key={hint}>{hint}</li>)}</ol>
            </details>}
            {task.tool_url && <Link className="il-generate-link" to={task.tool_url}>Open the pricing tool <ArrowRight size={14} aria-hidden="true"/></Link>}
            <Link className="il-generate-link" to={generatorLink(deskOf(task))}>Create another exercise for this desk <ArrowRight size={14} aria-hidden="true"/></Link>
          </div>
        </section>
      </div>
      <dialog ref={dialogRef} className="il-desk-panel" id="il-desk-tools" aria-labelledby="il-desk-panel-title"
        onClose={({ currentTarget }) => {
          if (currentTarget.open) return;
          setToolsState('closed');
          launcherRef.current?.focus();
        }}
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.defaultPrevented || event.currentTarget.matches(':modal')) return;
          event.preventDefault();
          event.currentTarget.close();
        }}>
        <header className="il-desk-panel-header">
          <div className="il-desk-panel-heading">
            <BarChart3 className="il-desk-panel-icon" size={20} aria-hidden="true"/>
            <div>
              <h2 id="il-desk-panel-title">Desk tools</h2>
              <p>Independent tools to explore price and risk.</p>
            </div>
          </div>
          <button type="button" className="il-tools-close" aria-label="Close tools" onClick={() => dialogRef.current.close()}>
            <X size={21} aria-hidden="true"/>
          </button>
        </header>
        <div className="il-desk-panel-content">
          {toolsState !== 'unopened' && <React.Suspense fallback={<p role="status">Loading desk tools…</p>}>
            <InterviewDeskTools storageKey={storageKey} desk={toolDesk}/>
          </React.Suspense>}
        </div>
      </dialog>
    </div>
  );
}

async function callInterview(path, token, body, method = body ? 'POST' : 'GET', options = {}) {
  let response;
  try { response = await fetch(`${getPracticeApiBase()}/interview${path}`, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
    ...options,
  }); } catch { throw new Error('The practice service did not respond. Your current answers are kept on this device. Please retry.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = response.status === 401 ? 'Sign in to save your work and continue the path.'
      : response.status === 403 ? 'Verify your account to access the full pilot. The first case is free to try.'
      : response.status === 429 ? 'Please wait a moment before trying again.'
      : response.status >= 500 ? 'Practice is temporarily unavailable. Your current answers are kept on this device. Please retry.'
      : typeof data.detail === 'string' ? data.detail
      : Array.isArray(data.detail) ? data.detail.slice(0, 2).map(item => item.msg || 'Invalid input').join(' ') : 'Check your answers and reasoning, then try again.';
    const error = new Error(message); error.status = response.status; throw error;
  }
  return data;
}

function Metrics({ metrics = emptyMetrics, caseCount }) {
  const rows = [
    ['Cases attempted', metrics.cases_attempted ?? 0, caseCount ? `of ${caseCount}` : 'recorded cases'],
    ['Independent checks passed', metrics.numerical_passes ?? 0, 'calculation'],
    ['Transfer checks passed', metrics.transfer_passes ?? 0, 'changed concept'],
    ['Reasoning self-reviewed', metrics.reasoning_reviews ?? 0, 'your assessment'],
  ];
  return <div className="il-metrics" aria-label="Recorded practice outcomes">{rows.map(([label, value, detail]) => <div key={label}><strong>{value}</strong><span>{label}</span><small>{detail}</small></div>)}</div>;
}

function Onboarding({ value, token, onSaved }) {
  const [form, setForm] = useState(value || { role: 'sales_trading', deadline: '', minutes_per_session: 30 });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => { if (value) setForm(value); }, [value]);
  const save = async (event) => {
    event.preventDefault(); setSaving(true); setMessage('');
    try {
      if (!token) { setMessage('Your suggested first session is ready below. Sign in to save a plan across devices.'); return; }
      const result = await callInterview('/onboarding', token, { role: form.role, deadline: form.deadline || null, minutes_per_session: Number(form.minutes_per_session) });
      onSaved(result.onboarding); setMessage('Your plan is saved. Start with a quote and explain how you would hedge it.');
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  };
  return <form className="il-plan" onSubmit={save}>
    <div className="il-eyebrow"><Target size={14}/>Your session plan</div>
    <h2>Set your preparation rhythm.</h2>
    <div className="il-plan-fields">
      <label>Target role<select aria-label="Target role" value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}><option value="sales_trading">Sales & trading</option><option value="structuring">Derivatives structuring</option><option value="market_risk">Market risk</option></select></label>
      <label>Interview date <span className="il-muted">(optional)</span><input aria-label="Interview date" type="date" value={form.deadline || ''} onChange={e => setForm({ ...form, deadline: e.target.value })}/></label>
      <label>Time per session<select aria-label="Time per session" value={form.minutes_per_session} onChange={e => setForm({ ...form, minutes_per_session: Number(e.target.value) })}>{[15, 30, 45, 60].map(m => <option key={m} value={m}>{m} minutes</option>)}</select></label>
    </div>
    <p className="il-muted">{Number(form.minutes_per_session) === 15 ? 'Today: attempt one quote, then review the calculation. Next session: test a changed assumption.' : 'Today: quote an option, review the hedge, then try a changed assumption. Choose another desk for your next session.'}</p>
    <div className="il-actions"><button className="btn btn-outline" disabled={saving}>{saving ? 'Saving…' : token ? 'Save my plan' : 'Use this plan'}</button><Link className="btn btn-primary" to="/interview/call-quote">Try the first case <ArrowRight size={15}/></Link></div>
    {message && <p className="il-status" role="status">{message}</p>}
  </form>;
}

function Feedback({ attempt, task, token, onReviewed, onError }) {
  const feedback = attempt.feedback || {};
  const [criteria, setCriteria] = useState((attempt.self_review || attempt.review)?.criteria || { assumptions: false, decision: false, limitations: false });
  const [notes, setNotes] = useState((attempt.self_review || attempt.review)?.notes || '');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(!!attempt.review || attempt.reasoning_reviewed === true);
  const numericalPass = attempt.numerical_pass ?? feedback.numerical_pass ?? false;
  const review = async (event) => {
    event.preventDefault(); setBusy(true);
    try {
      await callInterview(`/attempts/${encodeURIComponent(attempt.id)}/review`, token, { criteria, notes, client_request_id: makeId() });
      setSaved(true); onReviewed();
    } catch (error) { onError(error.message); }
    finally { setBusy(false); }
  };
  return <section className="il-feedback" aria-label="Your submitted attempt and correction" data-interview-feedback>
    <div className="il-editorial-review-label"><em>Correction</em><span>Numerical check</span></div>
    <div className="il-feedback-title"><CheckCircle2 size={23}/><div><h2>{attempt.reference_only ? 'Reference opened for study' : numericalPass ? 'Your numerical answer checks out.' : 'Compare your answer with the calculation.'}</h2><p>{attempt.independent ? 'First recorded attempt, with no correction opened on this account. Practice is not proctored.' : token ? 'This is a reviewed attempt. It does not count as a new independent pass.' : 'Preview result — not saved to an account.'}</p></div></div>
    <div className="il-checks">{(feedback.checks || []).map(check => <div className={`il-check ${check.passed ? 'passed' : ''}`} key={check.id}>
      <div><strong>{check.label || check.id}</strong><span>{check.passed ? 'Within tolerance' : attempt.reference_only ? 'Reference' : 'Review this'}</span></div>
      <dl><div><dt>Your answer</dt><dd><span className="il-check-value">{attempt.reference_only ? '—' : format(check.submitted)}</span><small className="il-check-unit">{check.unit}</small></dd></div><div><dt>Calculated answer</dt><dd><span className="il-check-value">{format(check.expected)}</span><small className="il-check-unit">{check.unit}</small></dd></div></dl>
      <p>{check.explanation}</p><small>Accepted absolute difference: {format(check.tolerance_abs)} {check.unit}</small>
    </div>)}</div>
    {!attempt.reference_only && <details className="il-disclosure"><summary>Your submitted reasoning</summary><p className="il-preserve">{attempt.reasoning}</p></details>}
    <div className="il-worked"><h3>How to defend the answer</h3>{typeof feedback.worked_solution === 'string' ? <p className="il-preserve">{feedback.worked_solution}</p> : Array.isArray(feedback.worked_solution) ? feedback.worked_solution.map((line, i) => <p key={i}>{typeof line === 'string' ? line : JSON.stringify(line)}</p>) : null}</div>
    {!attempt.reference_only && <form className="il-review" onSubmit={review}>
      <h3>Now review your reasoning</h3><p className="il-muted">The engine checks the numbers. These checks record your own review of the explanation; they are not an expert grade or a hiring certification.</p>
      {(task.rubric || [{ id: 'assumptions', label: 'I stated the relevant assumptions and units.' }, { id: 'decision', label: 'I connected the result to a hedge or desk decision.' }, { id: 'limitations', label: 'I explained a limitation of the calculation.' }]).map(item => <label className="il-checkbox" key={item.id}><input type="checkbox" checked={!!criteria[item.id]} onChange={e => { setCriteria({ ...criteria, [item.id]: e.target.checked }); setSaved(false); }}/><span>{item.label}</span></label>)}
      <label className="il-review-notes">What will you explain more clearly next time?<textarea rows={3} maxLength={2000} value={notes} onChange={e => { setNotes(e.target.value); setSaved(false); }} placeholder="For example: distinguish an option delta from the number of shares in the hedge."/></label>
      {token ? <button type="submit" className="btn btn-outline" disabled={busy}>{busy ? 'Saving…' : saved ? 'Self-review saved' : 'Save self-review'} {saved && <Check size={15}/>}</button> : <p className="il-muted"><Link to={interviewAuthLink('signup', task.id, task.variant)}>Create an account</Link> to save future attempts and self-review. This preview result is not transferred to an account.</p>}
    </form>}
    <div className="il-next"><div><span className="il-eyebrow">Test the idea, not your memory</span><h3>{task.variant === 'transfer' ? 'Continue your preparation' : 'A different assumption. A fresh answer.'}</h3><p className="il-muted">{task.variant === 'transfer' ? 'Return to the path to choose the next case. Reviewed retries remain separate from independent checks.' : 'The transfer version changes the problem you must reason through, rather than only changing the numbers.'}</p></div><Link className="btn btn-primary" to={task.variant === 'transfer' ? '/interview' : taskLink({ case_id: task.id, variant: 'transfer' })}>{task.variant === 'transfer' ? 'Back to my path' : 'Try the transfer case'} <ArrowRight size={15}/></Link></div>
  </section>;
}

export default function InterviewLab() {
  const auth = useAuth();
  return <InterviewWorkspace key={auth.user?.id || 'preview'} auth={auth}/>;
}

function InterviewWorkspace({ auth }) {
  const location = useLocation();
  const token = auth.session?.access_token || null;
  const owner = auth.user?.id || 'preview';
  const caseId = location.pathname.split('/').filter(Boolean)[1] || '';
  const variant = new URLSearchParams(location.search).get('variant') === 'transfer' ? 'transfer' : 'primary';
  const draftKey = `tpl.interview.draft.v1:${owner}:${caseId}:${variant}`;
  const [catalog, setCatalog] = useState(null);
  const [state, setState] = useState(null);
  const [stateError, setStateError] = useState('');
  const [task, setTask] = useState(null);
  const [taskErrorStatus, setTaskErrorStatus] = useState(null);
  const [answers, setAnswers] = useState({});
  const [reasoning, setReasoning] = useState('');
  const [attempt, setAttempt] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const submitKey = useRef(null);
  const restoredPhase = useRef(null);
  const identity = useRef(owner);
  const currentTaskKey = useRef(`${caseId}:${variant}`);
  identity.current = owner;
  currentTaskKey.current = `${caseId}:${variant}`;
  const refreshState = useCallback(async () => {
    if (!token) { setState(null); return null; }
    const result = await callInterview('/state', token);
    if (identity.current === owner) { setState(result); setStateError(''); }
    return result;
  }, [token, owner]);

  useEffect(() => {
    let live = true; setCatalog(null); setState(null); setStateError('');
    callInterview('/catalog', token).then(data => { if (live) setCatalog(data); }).catch(cause => { if (live) setError(cause.message); });
    if (token) refreshState().catch(cause => { if (live) setStateError(cause.message); });
    return () => { live = false; };
  }, [token, owner, refreshState, reloadKey]);

  useEffect(() => {
    let live = true; setTask(null); setTaskErrorStatus(null); setAttempt(null); setAnswers({}); setReasoning(''); setError(''); setBusy(false); submitKey.current = null; restoredPhase.current = null;
    if (!caseId || auth.isLoading) { setLoading(false); return () => { live = false; }; }
    setLoading(true);
    callInterview(`/cases/${encodeURIComponent(caseId)}?variant=${variant}`, token).then(data => {
      if (!live) return;
      setTask(data);
      try {
        const draft = JSON.parse(localStorage.getItem(draftKey) || 'null');
        if (draft) { setAnswers(draft.answers || {}); setReasoning(typeof draft.reasoning === 'string' ? draft.reasoning : ''); }
      } catch { /* A blocked or old draft does not prevent practice. */ }
      if (token) callInterview('/session', token, { case_id: caseId, variant, active_seconds: 0, client_request_id: makeId() }).catch(cause => { if (live) setStateError(cause.message); });
    }).catch(cause => { if (live) { setError(cause.message); setTaskErrorStatus(cause.status || 503); } }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [caseId, variant, token, draftKey, auth.isLoading, reloadKey]);

  useEffect(() => {
    if (!task || !token || !state || task.id !== caseId || task.variant !== variant) return;
    const key = `${owner}:${caseId}:${variant}`;
    if (restoredPhase.current === key) return;
    restoredPhase.current = key;
    const latest = [...(state.attempts || [])].reverse().find(item => item.case_id === caseId && item.variant === variant);
    if (latest) { setAnswers(latest.answers || {}); setReasoning(latest.reasoning || ''); setAttempt(latest); }
  }, [task, state, token, owner, caseId, variant]);

  const persistDraft = useCallback(() => {
    try {
      localStorage.setItem(draftKey, JSON.stringify({ answers, reasoning }));
      return true;
    } catch {
      return false;
    }
  }, [draftKey, answers, reasoning]);

  // A submitted answer is immutable on the server. The form draft is device-local.
  useEffect(() => {
    if (!task || task.id !== caseId || task.variant !== variant) return;
    persistDraft();
  }, [task, caseId, variant, persistDraft]);

  // Count only visible, focused use with recent input, never time with a hidden tab.
  useEffect(() => {
    if (!task || !token) return undefined;
    let lastInput = performance.now(), previous = performance.now(), seconds = 0;
    const interact = () => { lastInput = performance.now(); };
    const flush = () => {
      const amount = Math.min(300, Math.floor(seconds)); seconds -= amount;
      if (!amount) return;
      callInterview('/session', token, { case_id: caseId, variant, active_seconds: amount, client_request_id: makeId() }, 'POST', { keepalive: true }).catch(() => { /* Unacknowledged time is not claimed as saved. */ });
    };
    const interval = window.setInterval(() => { const now = performance.now(); if (document.visibilityState === 'visible' && document.hasFocus() && now - lastInput < 60000) seconds += Math.min(5, (now - previous) / 1000); previous = now; if (seconds >= 30) flush(); }, 5000);
    document.addEventListener('pointerdown', interact); document.addEventListener('keydown', interact); document.addEventListener('scroll', interact, { passive: true });
    window.addEventListener('pagehide', flush);
    return () => { clearInterval(interval); flush(); document.removeEventListener('pointerdown', interact); document.removeEventListener('keydown', interact); document.removeEventListener('scroll', interact); window.removeEventListener('pagehide', flush); };
  }, [task, token, caseId, variant]);

  const previousAttempts = (state?.attempts || []).filter(item => item.case_id === caseId && item.variant === variant);
  const resumePending = restoredPhase.current !== `${owner}:${caseId}:${variant}`;
  const visibleAttempt = attempt || (token && resumePending ? previousAttempts.at(-1) : null);
  const submit = async (event) => {
    event.preventDefault(); if (busy || !task) return; setBusy(true); setError('');
    const payload = { case_id: caseId, variant, answers: Object.fromEntries(task.questions.map(q => [q.id, Number(answers[q.id])])), reasoning: reasoning.trim() };
    const signature = JSON.stringify(payload);
    const requestedTask = `${caseId}:${variant}`;
    if (submitKey.current?.signature !== signature) submitKey.current = { signature, key: makeId() };
    try {
      const response = await callInterview(token ? '/attempts' : '/preview/check', token, { ...payload, client_request_id: submitKey.current.key });
      if (currentTaskKey.current !== requestedTask) return;
      setAttempt(response.attempt); if (token) await refreshState();
    } catch (cause) { if (currentTaskKey.current === requestedTask) setError(cause.message); }
    finally { if (currentTaskKey.current === requestedTask) setBusy(false); }
  };
  const reveal = async () => {
    if (!token || busy) return; setBusy(true); setError('');
    const requestedTask = `${caseId}:${variant}`;
    try { const result = await callInterview('/reveal', token, { case_id: caseId, variant, client_request_id: makeId() }); if (currentTaskKey.current !== requestedTask) return; setAttempt({ ...result, id: 'reference', reference_only: true, independent: false }); await refreshState(); }
    catch (cause) { if (currentTaskKey.current === requestedTask) setError(cause.message); } finally { if (currentTaskKey.current === requestedTask) setBusy(false); }
  };
  const exportReport = async () => {
    setBusy(true); setError('');
    try {
      const report = await callInterview('/export', token);
      const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'tpl-interview-practice-report.json'; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) { setError(cause.message); } finally { setBusy(false); }
  };

  const metrics = state?.metrics || emptyMetrics;
  const cases = catalog?.cases || [];
  const nextTask = state?.current_task || state?.next_task;
  const nextCase = cases.find(item => item.id === (nextTask?.case_id || nextTask?.id)) || cases[0];
  const caseOrder = cases.find(item => item.id === caseId)?.order;
  const taskMatches = task?.id === caseId && task?.variant === variant;
  const taskPending = auth.isLoading || loading || (!taskMatches && taskErrorStatus === null);
  const accountRequired = taskErrorStatus === 401 || taskErrorStatus === 403;
  const ready = task && task.questions?.every(q => answers[q.id] !== undefined && String(answers[q.id]).trim() !== '' && Number.isFinite(Number(answers[q.id]))) && reasoning.trim().length >= 40 && reasoning.trim().split(/\s+/).length >= 8;
  return <section className={`il-shell ${caseId ? 'il-desk il-editorial-pilot il-interview-workspace' : 'il-gallery il-interview-library'}`} lang="en" aria-label="Interview Lab" data-interview-lab>
    {!caseId ? <>
      <header className="il-hero">
        <div className="il-introduction">
          <span className="il-eyebrow">Interview Lab</span>
          <h1>Take a seat<br/><em>at the desk.</em></h1>
          <p>Choose a market case. Read the ticket, work out the numbers with the tools beside you, then explain what you would tell the interviewer.</p>
          {cases.length > 0 && <span className="il-session-meta">{cases.length} cases · Two scenarios per case · English</span>}
        </div>
        <section className="il-session-start" aria-label="Your next practice session">
          <span className="il-eyebrow">{state?.current_task ? 'Continue your work' : 'Start here'}</span>
          <h2>{nextCase?.title || 'Give your first European call quote'}</h2>
          <p className="il-muted">{nextTask?.variant === 'transfer' ? 'Resume the transfer version with its changed assumption.' : nextCase?.summary || 'Price a vanilla option and explain the units and delta.'}</p>
          <div className="il-actions"><Link className="btn btn-primary" to={taskLink(nextTask)}>{state?.current_task ? 'Resume my case' : 'Start the free case'} <ArrowRight size={16}/></Link>{nextCase && <span className="il-muted">{nextCase.minutes} min · {nextTask?.variant === 'transfer' ? 'Transfer check' : 'Primary case'}</span>}</div>
          {!token && <small>Try the first case as a visitor. Sign in with a verified account to open the full library and save your attempts.</small>}
        </section>
      </header>
      <section className="il-custom-practice" aria-labelledby="il-custom-practice-title">
        <div><h2 id="il-custom-practice-title">Bring <em>your own question.</em></h2><p>Choose a topic or describe a trade. The practice generator uses the finance library to build an exercise you can work through at your own pace.</p></div>
        <div><Link className="il-generate-link" to={generatorLink()}>Create a custom exercise <ArrowRight size={18} aria-hidden="true"/></Link><small>Starter plan or above</small></div>
      </section>
      {!catalog && !error && <p role="status">Loading the case library…</p>}
      {cases.length > 0 && <DeskCatalogue cases={cases} attempts={state?.attempts || []} signedIn={!!token}/>}
      <section className="il-library-plan" aria-label="Preparation settings">
        {token && <Metrics metrics={metrics} caseCount={cases.length}/>}
        <details>
          <summary>Plan your preparation</summary>
          <Onboarding key={owner} value={state?.onboarding} token={token} onSaved={onboarding => setState(current => ({ ...current, onboarding }))}/>
        </details>
      </section>
      {token && <><section className="il-record"><div><h2>A record of what you actually did.</h2><p>Export your original answers, calculated feedback and self-reviews. Observed active use: {Math.floor((metrics.active_seconds || 0) / 60)} min, excluding hidden or idle tabs. This is a learning record, not a certification.</p></div><button className="btn btn-outline" onClick={exportReport} disabled={busy}><Download size={15}/>Export my practice report</button></section><React.Suspense fallback={<p role="status">Loading portable practice files…</p>}><InterviewPortability token={token} state={state}/></React.Suspense></>}
    </> : <>
      {!taskMatches && <div className="il-case-top"><Link to="/interview"><ChevronLeft size={15}/>Desk library</Link><span>{variant === 'transfer' ? 'TRANSFER CASE' : 'PRIMARY CASE'}</span></div>}
      {taskPending && <p className="il-loading" role="status">Opening your case…</p>}
      {taskMatches &&
        <CaseWorkArea key={`${task.id}:${task.variant}`} task={task} owner={owner} reviewing={Boolean(visibleAttempt)} cases={cases} caseOrder={caseOrder} signedIn={Boolean(token)}>
          {token && !state && !stateError ? <p className="il-loading" role="status">Restoring your saved work…</p> : !visibleAttempt ?
            <InterviewCaseAnswer task={task} answers={answers} reasoning={reasoning} onReasoning={setReasoning}
              onAnswer={(id, value) => setAnswers(current => ({ ...current, [id]: value }))}
              onSave={persistDraft} onSubmit={submit} onReveal={reveal} ready={ready} busy={busy} retry={previousAttempts.length > 0} signedIn={Boolean(token)}/>
            : <Feedback key={visibleAttempt.id} attempt={visibleAttempt} task={task} token={token} onReviewed={() => refreshState().catch(cause => setError(cause.message))} onError={setError}/>}
          {previousAttempts.length > 0 && <details className="il-history"><summary>{previousAttempts.length} saved attempt{previousAttempts.length > 1 ? 's' : ''} for this version</summary>{previousAttempts.map(item => <button type="button" key={item.id} onClick={() => setAttempt(item)}><span>{item.created_at ? new Date(typeof item.created_at === 'number' ? item.created_at * 1000 : item.created_at).toLocaleString('en-GB') : 'Saved attempt'} · {item.numerical_pass ? 'Numerical check passed' : 'Needs review'}</span><small>{item.independent ? 'Independent' : 'Reviewed'}</small></button>)}</details>}
          {visibleAttempt && <button className="btn btn-ghost il-retry" onClick={() => { restoredPhase.current = `${owner}:${caseId}:${variant}`; setAttempt(null); submitKey.current = null; }}><RotateCcw size={14}/>Practise this version again · reviewed retry</button>}
        </CaseWorkArea>}
      {!taskPending && !taskMatches && <div className="il-unavailable"><h1>{accountRequired ? 'Continue with a verified account.' : taskErrorStatus === 404 ? 'That case was not found.' : 'This case could not be opened.'}</h1><p>{accountRequired ? 'The free first case remains available. A verified account opens the full desk library and saves your attempts.' : 'Your current draft is kept on this device. Retry below, or return to the desk library.'}</p><div className="il-actions">{accountRequired ? <><Link className="btn btn-primary" to="/interview/call-quote">Try the free case</Link><Link className="btn btn-outline" to={interviewAuthLink('signup', caseId, variant)}>Create a free account</Link><Link to={interviewAuthLink('login', caseId, variant)}>Sign in</Link></> : <Link className="btn btn-outline" to="/interview">Desk library</Link>}</div></div>}
    </>}
    {(error || stateError) && <div className="il-error" role="alert"><p>{error || stateError}</p><button type="button" className="btn btn-outline" onClick={() => { if (error) setReloadKey(key => key + 1); else refreshState().catch(cause => setStateError(cause.message)); }}>{error ? 'Retry practice' : 'Retry saved progress'}</button>{!token && <Link to={interviewAuthLink('login', caseId, variant)} style={{marginLeft:16}}>Sign in</Link>}</div>}
    <footer className="il-footer">Educational model inputs. No live quotes. No prediction of interview or hiring outcomes.</footer>
  </section>;
}
