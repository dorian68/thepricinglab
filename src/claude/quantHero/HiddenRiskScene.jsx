import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import SurfaceCanvas from './SurfaceCanvas';
import { drawRiskSurface, riskScenario, strikeGamma } from './riskSurface.mjs';

const place = ([left, top]) => ({ left, top });

export default function HiddenRiskScene() {
  const [layout, setLayout] = useState(null);

  return (
    <div className="quant-risk-scene">
      <div className="quant-risk-visual">
        <SurfaceCanvas
          className="quant-risk-canvas"
          draw={drawRiskSurface}
          onLayout={setLayout}
          label="Black–Scholes gamma of a European call across spot prices and time to expiry. Gamma concentrates near the strike as expiry approaches."
        />
        {layout && (
          <>
            <div className="quant-risk-focus" style={place(layout.tip)} data-gamma={strikeGamma}>
              <span className="quant-risk-beacon" aria-hidden="true" />
              <span className="quant-risk-callout"><strong>Gamma exposure</strong><span>2 days to expiry</span></span>
            </div>
            <span className="quant-risk-strike" style={place(layout.strike)}>Spot = strike</span>
          </>
        )}
      </div>
      <div className="quant-risk-shade" aria-hidden="true" />
      <div className="quant-risk-hedge" role="img" aria-label="Delta-hedged call. At the hedge point, delta is zero and gamma remains positive.">
        <span>Delta-hedged call</span>
        <strong aria-hidden="true">Δ = 0 <i /> <em>Γ &gt; 0</em></strong>
      </div>
      <div className="quant-hero-copy quant-risk-copy">
        <h1>What does your<br /> hedge actually<br /> <em>protect?</em></h1>
        <p>Change one assumption. Watch the risk move.</p>
        <Link className="quant-hero-cta" to="/tools/payoff">Explore a payoff <ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
      <div className="quant-risk-legend">
        <strong>Black–Scholes Gamma</strong>
        <span>European call · K {riskScenario.strike} · σ {riskScenario.volatility * 100}%</span>
      </div>
    </div>
  );
}
