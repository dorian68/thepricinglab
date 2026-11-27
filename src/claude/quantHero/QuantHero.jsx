import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import HiddenRiskScene from './HiddenRiskScene';
import './QuantHero.css';

const loadPricingScene = () => import('./PricingSurfaceScene');
const PricingSurfaceScene = lazy(loadPricingScene);
const scenes = [
  { id: 'hidden-risk', name: 'The Hidden Risk', Component: HiddenRiskScene },
  { id: 'pricing-surface', name: 'The Pricing Surface', Component: PricingSurfaceScene },
];
const rotationMs = 12_000;

export default function QuantHero() {
  const root = useRef(null);
  const [selected, select] = useState(0);
  const [ready, setReady] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = () => setReduced(media.matches);
    const onVisibilityChange = () => setPageVisible(!document.hidden);
    media.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', onVisibilityChange);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(root.current);
    const preload = window.setTimeout(() => {
      loadPricingScene().then(() => setReady(true)).catch(() => {});
    }, 400);
    return () => {
      window.clearTimeout(preload);
      observer.disconnect();
      media.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    if (!ready || paused || hovered || focused || reduced || !visible || !pageVisible) return;
    const timer = window.setTimeout(() => select(current => (current + 1) % scenes.length), rotationMs);
    return () => window.clearTimeout(timer);
  }, [selected, ready, paused, hovered, focused, reduced, visible, pageVisible]);

  return (
    <section
      ref={root}
      className="quant-hero"
      aria-label="Quantitative Canvas"
      aria-roledescription="carousel"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse') setHovered(false); }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
    >
      {scenes.map(({ id, Component }, index) => {
        const active = index === selected;
        return <div key={id} className="quant-hero-scene" data-scene={id} data-active={active} aria-hidden={!active} inert={active ? undefined : ''}>
          <Suspense fallback={null}>{(index === 0 || ready) && <Component />}</Suspense>
        </div>;
      })}
      <div className="quant-scene-navigation" role="group" aria-label="Hero scenes">
        <span aria-hidden="true">{selected === 0 ? '01' : '02'} / 02</span>
        {scenes.map(({ id, name }, index) => <button
          key={id}
          type="button"
          className="quant-scene-selector"
          aria-label={name}
          aria-pressed={selected === index}
          disabled={index === 1 && !ready}
          onClick={() => select(index)}
        />)}
        {!reduced && <button type="button" className="quant-scene-pause" aria-label={paused ? 'Play scene rotation' : 'Pause scene rotation'} onClick={() => setPaused(current => !current)}>
          {paused ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        </button>}
      </div>
    </section>
  );
}
