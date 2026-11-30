import React, { useRef, useState } from 'react';
import { ArrowRight, Bold, Bookmark, ChevronDown, CircleHelp, Code2, Italic, Lightbulb, List, Sigma } from 'lucide-react';

const ReasoningMarkdown = React.lazy(() => import('./CourseMarkdown'));
const reasoningLimit = 5000;
const formats = [
  { label: 'Bold', Icon: Bold, before: '**', after: '**', sample: 'text' },
  { label: 'Italic', Icon: Italic, before: '*', after: '*', sample: 'text' },
  { label: 'Bulleted list', Icon: List, before: '\n- ', after: '\n', sample: 'point' },
  { label: 'Inline code', Icon: Code2, before: '`', after: '`', sample: 'code' },
  { label: 'Insert LaTeX', Icon: Sigma, before: '$', after: '$', sample: '\\Delta' },
];
const stepNumber = value => String(value).padStart(2, '0');
const formatValue = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6 });

function ReasoningEditor({ value, onChange }) {
  const editor = useRef(null);
  const [preview, setPreview] = useState(false);
  const insert = ({ before, after, sample, label }) => {
    const input = editor.current;
    const { selectionStart, selectionEnd } = input;
    const selected = value.slice(selectionStart, selectionEnd) || sample;
    const text = label === 'Bulleted list' ? selected.replaceAll('\n', '\n- ') : selected;
    const next = value.slice(0, selectionStart) + before + text + after + value.slice(selectionEnd);
    if (next.length > reasoningLimit) return;
    onChange(next);
    requestAnimationFrame(() => {
      const start = selectionStart + before.length;
      input.focus({ preventScroll: true });
      input.setSelectionRange(start, start + text.length);
    });
  };
  return (
    <div className="il-reasoning-editor">
      <div className="il-editor-commands" role="group" aria-label="Reasoning formatting">
        {formats.map(({ Icon, ...format }) => <button type="button" key={format.label} title={format.label} aria-label={format.label}
          disabled={preview || value.length >= reasoningLimit} onClick={() => insert(format)}><Icon size={16} aria-hidden="true"/></button>)}
        <button type="button" className="il-editor-preview-toggle" aria-label="Preview reasoning" aria-pressed={preview}
          onClick={() => setPreview(active => !active)}>{preview ? 'Edit text' : 'Preview'}</button>
      </div>
      <textarea ref={editor} hidden={preview} id="il-reasoning-text" aria-label="Your reasoning" aria-describedby="il-reasoning-prompt il-reasoning-guidance"
        required minLength={40} maxLength={reasoningLimit} rows={3} value={value} onChange={event => onChange(event.target.value)} placeholder="Write your analysis…"/>
      {preview && <div className="il-reasoning-preview" role="region" aria-label="Reasoning preview">
        {value.trim() ? <React.Suspense fallback={<p role="status">Loading preview…</p>}><ReasoningMarkdown>{value}</ReasoningMarkdown></React.Suspense> : <p className="il-muted">Write your analysis to preview it here.</p>}
      </div>}
      <span className="il-editor-count">{value.length.toLocaleString('en-US')} / {reasoningLimit.toLocaleString('en-US')}</span>
    </div>
  );
}

function questionNotes(task, question) {
  if (task.id !== 'call-quote') return {};
  const isPut = task.ticket?.optionType === 'put';
  if (question.id === 'price') return {
    symbol: isPut ? 'P' : 'C',
    prompt: 'Compute the model premium using Black–Scholes.',
    hint: 'Use the Black–Scholes formula with the market inputs above.',
  };
  if (question.id === 'delta') return {
    symbol: 'Δ',
    prompt: 'Compute the option delta, the local slope of price with respect to spot.',
    hint: isPut ? 'Put delta is e⁻ᑫᵀ[N(d₁) − 1].' : 'Call delta is e⁻ᑫᵀ N(d₁).',
  };
  return {};
}

export default function InterviewCaseAnswer({ task, answers, reasoning, onAnswer, onReasoning, onSave, onSubmit, onReveal, busy, ready, retry, signedIn }) {
  const [draftMessage, setDraftMessage] = useState('');
  const [inlineHintsOpen] = useState(() => window.matchMedia('(min-width: 821px)').matches);
  const updateReasoning = value => { setDraftMessage(''); onReasoning(value); };
  const updateAnswer = (id, value) => { setDraftMessage(''); onAnswer(id, value); };

  return (
    <form className="il-answer-form il-stepped-form" aria-labelledby="il-answer-title" onSubmit={onSubmit}>
      <ol className="il-answer-steps">
        {task.questions.map((question, index) => {
          const notes = questionNotes(task, question);
          return (
            <li key={question.id} className="il-answer-step" data-first={index === 0}>
              <span className="il-answer-step-number" aria-hidden="true">{stepNumber(index + 1)}</span>
              <div className={notes.hint ? 'il-step-content il-step-with-hint' : 'il-step-content'}>
                <label className="il-question">
                  <span className="il-step-heading">
                    <span className="il-step-title">{question.label}</span>
                    <small className="il-answer-tolerance" id={`il-tolerance-${question.id}`}>Tolerance ±{formatValue.format(question.tolerance_abs)} {question.unit}</small>
                  </span>
                  {notes.prompt && <span className="il-step-prompt">{notes.prompt}</span>}
                  <div className="il-answer-value">
                    {notes.symbol && <em className="il-answer-symbol" aria-hidden="true">{notes.symbol} =</em>}
                    <div className="il-answer-input">
                      <input aria-label={question.label} aria-describedby={`il-tolerance-${question.id}`} type="number" step="any" placeholder="Enter a value…" required value={answers[question.id] ?? ''}
                        onChange={event => updateAnswer(question.id, event.target.value)}/>
                      <strong>{question.unit}</strong>
                    </div>
                  </div>
                </label>
                {notes.hint && <details className="il-inline-hint" open={inlineHintsOpen}>
                  <summary><Lightbulb size={16} aria-hidden="true"/> Hint<span className="il-sr-only"> for {question.label.toLowerCase()}</span></summary>
                  <p>{notes.hint}</p>
                </details>}
              </div>
            </li>
          );
        })}
        <li className="il-answer-step il-reasoning-step">
          <span className="il-answer-step-number" aria-hidden="true">{stepNumber(task.questions.length + 1)}</span>
          <div className="il-step-content il-reasoning">
            <label className="il-step-title" htmlFor="il-reasoning-text">Reasoning</label>
            <p className="il-step-prompt" id="il-reasoning-prompt">{task.reasoning_prompt || 'Explain the assumptions, the decision and one limitation.'}</p>
            <ReasoningEditor value={reasoning} onChange={updateReasoning}/>
          </div>
        </li>
      </ol>
      <div className="il-answer-actions">
        <details className="il-desk-hints">
          <summary><CircleHelp size={18} aria-hidden="true"/> Need a hint? <ChevronDown size={13} aria-hidden="true"/></summary>
          <ol>{(task.hints || []).map(line => <li key={line}>{line}</li>)}</ol>
        </details>
        <button type="button" className="il-save-draft" onClick={() => setDraftMessage(onSave() ? 'Draft saved on this device.' : 'This browser could not save your draft.')}>
          <Bookmark size={17} aria-hidden="true"/> Save draft
        </button>
        <button type="submit" className="btn btn-primary il-submit-answer" disabled={!ready || busy}>
          {busy ? 'Checking your answer…' : retry ? 'Submit a reviewed retry' : 'Submit & check my answer'} <ArrowRight size={16} aria-hidden="true"/>
        </button>
      </div>
      <div className="il-answer-save-note">
        <small id="il-reasoning-guidance">Reasoning requires at least 40 characters and eight words. If you used a calculator, state your inputs and method.</small>
        <span>{signedIn ? 'Submitted attempts are saved to your account' : 'Preview only · submitted results are not saved'}</span>
        {draftMessage && <span role="status">{draftMessage}</span>}
      </div>
      {signedIn && <details className="il-disclosure">
        <summary>Prefer to study the reference first?</summary>
        <p>Opening the reference marks this version as reviewed. A later answer to it will not count as an independent pass. You can still test a fresh transfer case.</p>
        <button type="button" className="btn btn-outline" onClick={onReveal} disabled={busy}>Reveal reference · study only</button>
      </details>}
    </form>
  );
}
