import { useEffect, useState } from 'react';
import HiddenRiskScene from './HiddenRiskScene';
import MarketSmileScene from './MarketSmileScene';
import './QuantHero.css';

const storageKey = 'tpl.quantHero.nextScene.v1';
let nextScene;

function sceneForArrival() {
  if (nextScene) return nextScene;
  try {
    if (window.sessionStorage.getItem(storageKey) === 'market-smile') return 'market-smile';
  } catch {
    // Browsers may disable storage. The first arrival still has a scene.
  }
  return 'hidden-risk';
}

export default function QuantHero() {
  const [id] = useState(sceneForArrival);
  const Scene = id === 'hidden-risk' ? HiddenRiskScene : MarketSmileScene;

  useEffect(() => {
    // HomePage mounts when the user arrives. Remember the scene for the next arrival.
    nextScene = id === 'hidden-risk' ? 'market-smile' : 'hidden-risk';
    try {
      window.sessionStorage.setItem(storageKey, nextScene);
    } catch {
      // Keep the next scene in memory for links within the current document.
    }
  }, [id]);

  return (
    <section className="quant-hero" aria-label="Quantitative Canvas">
      <div className="quant-hero-scene" data-scene={id} data-active="true">
        <Scene />
      </div>
    </section>
  );
}
