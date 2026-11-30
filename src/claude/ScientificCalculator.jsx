import React, { useState } from 'react';
import { evaluateScientificExpression } from '../lib/scientificExpression.mjs';

const format = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 12 });

export default function ScientificCalculator() {
  const [expression, setExpression] = useState('');
  const [history, setHistory] = useState([]);
  const [current, setCurrent] = useState(null);
  const [error, setError] = useState('');
  function calculate(event) {
    event.preventDefault();
    try {
      const calculation = { expression: expression.trim(), value: evaluateScientificExpression(expression) };
      setHistory(previous => [calculation, ...previous.filter(item => item.expression !== calculation.expression)].slice(0, 6));
      setCurrent(calculation);
      setError('');
    } catch (issue) {
      setCurrent(null);
      setError(issue.message);
    }
  }
  function edit(value) {
    setExpression(value);
    setCurrent(null);
    setError('');
  }
  return <form className="idt-expression" onSubmit={calculate}>
    <label>Mathematical expression
      <input type="text" spellCheck={false} autoComplete="off" maxLength={240} value={expression}
        onChange={event => edit(event.target.value)} placeholder="e.g. N(0.35) + sqrt(4)"/>
    </label>
    <p className="idt-note">Use parentheses, + − × ÷, ^, sqrt, ln, log, exp, abs, N and φ.</p>
    <button type="submit" className="idt-calculate">Evaluate</button>
    {current && <div className="idt-calculator-result"><span>{current.expression}</span>
      <output aria-label="Expression result" aria-live="polite">{format.format(current.value)}</output></div>}
    {error && <p className="idt-error" role="alert">{error}</p>}
    {history.length > 0 && <details className="idt-expression-history"><summary>Recent calculations</summary>
      <ul>{history.map(item => <li key={item.expression}><button type="button" className="idt-text-button"
        onClick={() => edit(item.expression)}>{item.expression}</button><span>{format.format(item.value)}</span></li>)}</ul>
    </details>}
  </form>;
}
