import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import SurfaceCanvas from './SurfaceCanvas';
import { callPrice, drawPricingSurface, pricingScenario } from './pricingSurface.mjs';

const scenarioRows = [
  ['S', pricingScenario.spot], ['K', pricingScenario.strike],
  ['σ', `${pricingScenario.volatility * 100}%`], ['T', '30 days'],
  ['Call price', callPrice.toFixed(4)],
];

export default function PricingSurfaceScene() {
  const [layout, setLayout] = useState(null);
  return (
    <div className="quant-pricing-scene">
      <div className="quant-pricing-visual">
        <SurfaceCanvas
          className="quant-pricing-canvas"
          draw={drawPricingSurface}
          onLayout={setLayout}
          label="Black–Scholes European call price over spot and volatility. The highlighted curve uses a fixed volatility of 20%."
        />
        {layout && <span className="quant-pricing-point" style={{ left: layout.point[0], top: layout.point[1] }} aria-hidden="true" />}
      </div>
      <div className="quant-pricing-annotation"><strong>Black–Scholes Price Surface</strong><span>European call · r 0% · q 0%</span></div>
      <div className="quant-hero-copy quant-pricing-copy">
        <h1>Price is not<br /> a number.<br /> It is a <em>surface.</em></h1>
        <p>See how volatility reshapes the trade.</p>
        <Link className="quant-hero-cta" to="/tools/bs-pricer">Try the calculator <ArrowRight size={18} aria-hidden="true" /></Link>
      </div>
      <div className="quant-pricing-params">
        <dl>{scenarioRows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <span>Educational scenario</span>
      </div>
    </div>
  );
}
