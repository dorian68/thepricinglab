import React, { useState } from 'react';
import { FocusCanvas, FocusPanel, AssumptionSection, useFocusCanvas } from '../components/tools/FocusCanvas';
import './portfolioConstruction.css';

function ViewBook({ ready = false }) {
  const { openInspector, closeInspector, setView } = useFocusCanvas();
  return <button className="risk-lab-secondary" type="button" onClick={ready ? () => { setView('explore'); closeInspector(); } : openInspector}>{ready ? 'View exposures' : 'Set the book & calculate'}</button>;
}

export default function PortfolioConstructionWorkspace({ title, eyebrow, description, methodology, values, legs, setLegs, set, setLeg, addPosition, greek, setGreek, mode, setMode, execution, snapshot, stale, busy, run, exportEvidence, exposuresId, metrics, format, signed, Contributions }) {
  const [selectedLegId, setSelectedLegId] = useState('leg-1');
  const selectedLeg = legs.find(leg => leg.id === selectedLegId) || legs[0];
  const selectedIndex = legs.indexOf(selectedLeg);
  const selected = snapshot?.totals[greek];
  const selectedComputed = snapshot?.base.legs.find(leg => leg.id === selectedLeg.id);
  const add = () => { const id = addPosition(); if (id) setSelectedLegId(id); };
  const scope = <details className="risk-lab-evidence"><summary>Scope &amp; conventions</summary>
    <p>Homogeneous European vanilla book: a single underlying denominated in USD, one maturity and constant volatility, continuous rates and dividend yield, ACT/365F Theta. No market data is fetched.</p>
    <p>Changing a common input changes every position. Different underlyings, currencies, maturities and per-leg volatility are outside this pilot. No cross-currency or cross-underlying risk is added together.</p>
    <p>The scenario reprices the identical book at shocked spot and volatility. Both points must stay inside the engine's supported domain. It is a same-date theoretical mark change, not realized P&amp;L or terminal payoff.</p>
  </details>;
  return <div className="portfolio-construction">
    <FocusCanvas title={title || <>Portfolio Greeks <em>Studio.</em></>} eyebrow={eyebrow || 'Tools / Portfolio Analytics'} description={description || 'See what cancels. See what remains.'} wide
      views={{ explore: 'Construct', analyze: 'Analyze', evidence: 'Model & evidence' }} inspectorLabel="Book & assumptions" inspectorTitle="Build the book"
      inspector={<form onSubmit={run} noValidate>
        <AssumptionSection title="Selected position" summary={selectedLeg.side + ' ' + selectedLeg.type + ' · K ' + selectedLeg.strike} defaultOpen>
          <fieldset disabled={busy}><legend className="sr-only">Selected option position</legend>
            <div className="portfolio-inspector-fields">
              <label className="portfolio-wide-field">Position<select aria-label="Selected portfolio position" value={selectedLeg.id} onChange={event => setSelectedLegId(event.target.value)}>{legs.map((leg, index) => <option key={leg.id} value={leg.id}>{index + 1} · {leg.side} {leg.quantity}× {leg.type} · K {leg.strike}</option>)}</select></label>
              <label>Option type<select aria-label={`Position ${selectedIndex + 1} option type`} value={selectedLeg.type} onChange={event => setLeg(selectedLeg.id, 'type', event.target.value)}><option value="call">Call</option><option value="put">Put</option></select></label>
              <label>Side<select aria-label={`Position ${selectedIndex + 1} side`} value={selectedLeg.side} onChange={event => setLeg(selectedLeg.id, 'side', event.target.value)}><option value="long">Long</option><option value="short">Short</option></select></label>
              <label>Strike (USD)<input aria-label={`Position ${selectedIndex + 1} strike (USD)`} type="number" step="any" min="0.00000001" max="1000000000" required value={selectedLeg.strike} onChange={event => setLeg(selectedLeg.id, 'strike', event.target.value)}/></label>
              <label>Contracts<input aria-label={`Position ${selectedIndex + 1} contracts`} type="number" step="1" min="1" max="1000000" required value={selectedLeg.quantity} onChange={event => setLeg(selectedLeg.id, 'quantity', event.target.value)}/></label>
            </div>
            <div className="portfolio-inspector-actions"><button type="button" className="risk-lab-secondary" disabled={legs.length === 1} aria-label={`Remove position ${selectedIndex + 1}`} onClick={() => setLegs(previous => previous.filter(leg => leg.id !== selectedLeg.id))}>Remove position</button><button type="button" className="risk-lab-secondary" disabled={legs.length >= 20} onClick={add}>Add position</button></div>
          </fieldset>
        </AssumptionSection>
        <AssumptionSection title="Shared book assumptions" summary={'USD · S ' + values.spot + ' · σ ' + values.volatility + '%'}>
          <fieldset disabled={busy}><legend className="sr-only">Common market and contract assumptions</legend><div className="portfolio-inspector-fields">{[
            ['spot', 'Spot (USD)', 0.00000001, 1000000000], ['volatility', 'Volatility (%)', 0.0001, 500],
            ['maturity', 'Maturity (years)', 0.00000001, 100], ['multiplier', 'Units / contract', 0.00000001, 1000000000],
            ['rate', 'Rate (%)', -100, 100], ['dividend', 'Dividend yield (%)', -100, 100],
          ].map(([key, label, min, max]) => <label key={key}>{label}<input type="number" step="any" required min={min} max={max} value={values[key]} onChange={event => set(key, event.target.value)}/></label>)}</div></fieldset>
        </AssumptionSection>
        <AssumptionSection title="Exact repricing scenario" summary={'Spot ' + values.spotShock + '% · vol ' + values.volShock + ' pp'}>
          <fieldset disabled={busy}><legend className="sr-only">Same-date scenario shocks</legend><div className="portfolio-inspector-fields"><label>Spot shock (%)<input type="number" step="any" required value={values.spotShock} onChange={event => set('spotShock', event.target.value)}/></label><label>Volatility shock (points)<input type="number" step="any" required value={values.volShock} onChange={event => set('volShock', event.target.value)}/></label></div></fieldset>
        </AssumptionSection>
        <div className="portfolio-inspector-run"><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Calculating…' : 'Calculate portfolio'}</button>
          {execution.error && <p role="alert">{execution.error}</p>}
          {stale && <p role="status">Inputs changed. Displayed exposures belong to the previous run. Recalculate to update.</p>}
          {snapshot && !stale && !busy && <><p role="status">Portfolio and scenario calculated.</p><ViewBook ready/></>}
        </div>
      </form>}>
      <FocusPanel view="explore">
        <section id={exposuresId} aria-label="Portfolio exposures and positions">
          <div className="portfolio-position-list" role="group" aria-label="Portfolio construction positions">{legs.map((leg, index) => <button key={leg.id} type="button" aria-pressed={selectedLeg.id === leg.id} onClick={() => setSelectedLegId(leg.id)}>{index + 1} · {leg.side} {leg.quantity}× {leg.type} · K {leg.strike}</button>)}<button type="button" disabled={busy || legs.length >= 20} onClick={add}>+ Add position</button></div>
          {snapshot ? <>
            <div className="risk-lab-metric"><span>{stale ? 'Previous run · ' : ''}{mode === 'net' ? 'Net' : 'Gross'} {metrics[greek].title}</span><strong>{mode === 'net' ? signed(selected.net) : format(selected.gross)}</strong><span>{metrics[greek].unit}</span></div>
            <div className="risk-lab-modes" role="group" aria-label="Greek to inspect">{Object.entries(metrics).map(([key, data]) => <button type="button" key={key} aria-pressed={greek === key} onClick={() => setGreek(key)}>{data.title}</button>)}</div>
            <div className="risk-lab-modes" role="group" aria-label="Exposure aggregation">{['net', 'gross'].map(key => <button type="button" key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>{key === 'net' ? 'Signed / net' : 'Absolute / gross'}</button>)}</div>
            <Contributions analysis={snapshot.base} greek={greek} mode={mode} selectedLeg={selectedLeg.id} onSelectLeg={id => { if (legs.some(leg => leg.id === id)) setSelectedLegId(id); }}/>
            <dl className="risk-lab-strip"><div><dt>Positive {metrics[greek].title}</dt><dd>{signed(selected.positive)}</dd></div><div><dt>Negative {metrics[greek].title}</dt><dd>{signed(selected.negative)}</dd></div><div><dt>Net {metrics[greek].title}</dt><dd>{signed(selected.net)}</dd></div><div><dt>Gross {metrics[greek].title}</dt><dd>{format(selected.gross)}</dd></div></dl>
            <p className="portfolio-selected-context">Selected draft · {selectedIndex + 1}. {selectedLeg.side} {selectedLeg.quantity}× European {selectedLeg.type} · strike USD {selectedLeg.strike}<span>{selectedComputed ? (stale ? 'Last calculated ' : 'Calculated ') + metrics[greek].title + ' contribution: ' + signed(selectedComputed.greeks[greek]) + ' · ' + metrics[greek].unit : 'This position has not been calculated yet.'}</span></p>
          </> : <div className="portfolio-construct-empty"><h2>Individual positions. One book.</h2><p>Select and edit one position at a time, then calculate the signed contribution of every leg. Net reveals what cancels; gross retains the magnitude of the exposures.</p><ViewBook/></div>}
          {stale && <p className="portfolio-snapshot-notice" role="status">The graph belongs to the previous calculated book. Recalculate the draft to update exposures.</p>}
          <p className="risk-lab-note">One USD underlying · common maturity, volatility and multiplier · positive integer contracts · up to 20 positions.</p>
        </section>
      </FocusPanel>
      <FocusPanel view="analyze">{snapshot ? <section className="portfolio-analyze" aria-label="Portfolio scenario analysis">
        {stale && <p role="status">Previous run. Recalculate the changed inputs to update this analysis.</p>}
        <h2>Position contributions</h2><div role="region" aria-label="Position contribution table" tabIndex={0} style={{ overflowX: 'auto' }}><table className="risk-lab-table"><caption className="sr-only">Signed {metrics[greek].title} and exact same-date scenario mark changes for every position.</caption><thead><tr><th scope="col">Position</th><th scope="col">K (USD)</th><th scope="col">{metrics[greek].title}</th><th scope="col">Mark Δ (USD)</th></tr></thead><tbody>{snapshot.base.legs.map((leg, index) => <tr key={leg.id}><th scope="row">{index + 1}. {leg.side === 'long' ? '+' : '−'}{leg.quantity} {leg.type}</th><td>{format(leg.strike)}</td><td>{signed(leg.greeks[greek])}</td><td>{signed(snapshot.scenarioContributions[index].change)}</td></tr>)}</tbody><tfoot><tr><th scope="row">Net book</th><td>—</td><td>{signed(selected.net)}</td><td>{signed(snapshot.scenarioPnl)}</td></tr></tfoot></table></div>
        <dl className="risk-lab-strip"><div><dt>Base mark (USD)</dt><dd>{signed(snapshot.base.summary.currentModelValue)}</dd></div><div><dt>Shocked mark (USD)</dt><dd>{signed(snapshot.shocked.summary.currentModelValue)}</dd></div><div><dt>Exact mark change (USD)</dt><dd>{signed(snapshot.scenarioPnl)}</dd></div></dl>
        <p>Scenario: spot {signed(snapshot.shock.spotPercent)}%, volatility {signed(snapshot.shock.volatilityPoints)} points. Same positions and valuation date; no trading, passage of time, funding or transaction costs.</p>
      </section> : <div className="portfolio-construct-empty"><h2>A calculated book comes first.</h2><p>Calculate the declared positions to compare exact scenario marks and their signed contributions.</p><ViewBook/></div>}</FocusPanel>
      <FocusPanel view="evidence"><section className="portfolio-evidence" aria-label="Portfolio model and evidence">
        {snapshot ? <><h2>Model &amp; reproducible evidence</h2><p>Payoff Strategy engine {snapshot.base.engineVersion}, European Black–Scholes–Merton under Q. Every contribution includes side × contracts × common multiplier. One volatility/rate point is one percentage point; Theta is per calendar day. Gross is the sum of absolute contributions, not a directional book Greek.</p><p>Base analysis</p><code>{snapshot.base.analysisId}</code><p>Shocked analysis</p><code>{snapshot.shocked.analysisId}</code><button className="risk-lab-secondary" type="button" disabled={stale || busy} onClick={exportEvidence}>Export JSON evidence</button>{stale && <p role="status">Recalculate the changed inputs before exporting.</p>}</> : <p>No calculated portfolio yet. Evidence exports become available after a valid run.</p>}
        {scope}{methodology}
      </section></FocusPanel>
    </FocusCanvas>
  </div>;
}
