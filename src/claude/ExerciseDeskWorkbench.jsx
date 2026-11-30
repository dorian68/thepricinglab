import React, { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import './exerciseDeskWorkbench.css';

const DeskTools = React.lazy(() => import('./InterviewDeskTools'));
const TOPICS = {
  'Black-Scholes': ['equity-derivatives', 'bs-pricer', 'Black–Scholes Full Lab'],
  Greeks: ['equity-derivatives', 'bs-pricer', 'Black–Scholes and Greeks'],
  Rates: ['rates', 'curve', 'Yield Curve Studio'],
  'Fixed Income': ['rates', 'bond', 'Bond Pricing & Risk Explorer'],
  Risk: ['market-risk', 'portfolio-greeks', 'Portfolio Greeks Lab'],
  'Monte Carlo': [null, 'mc', 'Monte Carlo Laboratory'],
  Volatility: [null, 'iv-calc', 'Volatility Analytics'],
};
const CASES = {
  'delta-hedge': ['equity-derivatives', 'delta-hedging', 'Delta Hedging Simulator'],
  'options-book-greeks': ['equity-derivatives', 'portfolio-greeks', 'Portfolio Greeks Lab'],
  'curve-boot': ['rates', 'curve', 'Yield Curve Studio'],
  'bond-duration': ['rates', 'bond', 'Bond Pricing & Risk Explorer'],
  'mc-asian': [null, 'mc', 'Monte Carlo Laboratory'],
  'smile-fit': [null, 'calib', 'Model Calibration Lab'],
  'iv-newton': ['equity-derivatives', 'bs-pricer', 'Black–Scholes and implied volatility'],
};

export default function ExerciseDeskWorkbench({ exerciseId, category, owner }) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const id = useId();
  const [desk, route, label] = CASES[exerciseId] ?? TOPICS[category] ?? [];
  function toggle() {
    setOpen(previous => !previous);
    setMounted(true);
  }
  return <section className="exercise-desk-workbench" aria-label="Working instruments">
    <button className="exercise-desk-toggle" type="button" onClick={toggle} aria-expanded={open} aria-controls={id}>
      <span>Desk tools</span><span aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    <div id={id} hidden={!open}>
      {mounted && <React.Suspense fallback={<p role="status">Loading desk tools…</p>}>
        <DeskTools desk={desk || 'equity-derivatives'} referenceOnly={!desk} formulaDomain={desk || (route === 'mc' ? 'methods' : 'all')}
          storageKey={owner ? 'exercise:' + owner + ':' + exerciseId : undefined}/>
      </React.Suspense>}
      {route && <Link className="exercise-desk-full-lab" to={'/tools/' + route}>{label} ↗</Link>}
    </div>
  </section>;
}
