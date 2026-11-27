import { useState } from 'react';
import { Link } from 'react-router-dom';
import SurfaceCanvas from './SurfaceCanvas';
import { drawMarketSmile, MARKET_SMILE_ATM_VOL, MARKET_SMILE_SCENARIO } from './marketSmileRenderer.mjs';
import './MarketSmileScene.css';

const place = ([left, top]) => ({ left, top });
const maturityDays = MARKET_SMILE_SCENARIO.maturityDays;

function SmileAnnotation({ point, wing, children }) {
  return (
    <div className={`quant-market-anchor quant-market-anchor--${wing}`} style={place(point)}>
      <span className="quant-market-dot" aria-hidden="true" />
      <svg className="quant-market-leader" viewBox="0 0 40 62" preserveAspectRatio="none" aria-hidden="true">
        <path d={wing === 'left' ? 'M0 62 L40 0' : 'M0 0 L40 62'} />
      </svg>
      <span className="quant-market-label">{children}</span>
    </div>
  );
}

export default function MarketSmileScene() {
  const [layout, setLayout] = useState(null);

  return (
    <div className="quant-market-scene" data-vol-atm={MARKET_SMILE_ATM_VOL}>
      <SurfaceCanvas
        className="quant-market-canvas"
        draw={drawMarketSmile}
        onLayout={setLayout}
        label={`Illustrative ${maturityDays}-day implied-volatility smile across strikes. The left wing is steeper than the right. The simulated price candles below it use a separate scale.`}
      />
      <div className="quant-market-copy quant-hero-copy">
        <h1>The market is<br /> <em>pricing a story.</em></h1>
        <p>Learn to read the assumptions behind every number.</p>
        <div className="quant-market-actions">
          <Link className="quant-hero-cta" to="/interview/call-quote">See an interview case</Link>
        </div>
      </div>
      <p className="quant-market-scenario">Simulated scenario</p>
      {layout && (
        <>
          <SmileAnnotation point={layout.impliedVol} wing="left">Implied vol</SmileAnnotation>
          <SmileAnnotation point={layout.skew} wing="right">Skew</SmileAnnotation>
          <span className="quant-market-anchor quant-market-anchor--trough" style={place(layout.trough)} aria-hidden="true">
            <span className="quant-market-dot" />
          </span>
        </>
      )}
      <p className="quant-market-caption">{maturityDays}-day smile <span>·</span> simulated price candles</p>
    </div>
  );
}
