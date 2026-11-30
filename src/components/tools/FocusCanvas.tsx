import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { Settings2, X } from 'lucide-react';
import './FocusCanvas.css';

export type FocusView = 'explore' | 'analyze' | 'evidence';
const VIEW_LABELS: Record<FocusView, string> = { explore: 'Explore', analyze: 'Analyze', evidence: 'Model & evidence' };
const VIEW_ORDER: FocusView[] = ['explore', 'analyze', 'evidence'];

type Workspace = {
  id: string;
  view: FocusView;
  setView: (view: FocusView) => void;
  openInspector: () => void;
  closeInspector: () => void;
};
const WorkspaceContext = createContext<Workspace | null>(null);

export function useFocusCanvas() {
  const context = useContext(WorkspaceContext);
  if (!context) throw new Error('Focus Canvas controls require a workspace.');
  return context;
}

type FocusCanvasProps = {
  title?: ReactNode;
  eyebrow?: ReactNode;
  description?: ReactNode;
  headerActions?: ReactNode;
  inspector?: ReactNode;
  inspectorLabel?: string;
  inspectorTitle?: string;
  inspectorHint?: ReactNode;
  views?: Partial<Record<FocusView, string>>;
  workspaceView?: FocusView;
  onWorkspaceViewChange?: (view: FocusView) => void;
  wide?: boolean;
  children: ReactNode;
};

export function FocusCanvas({
  title, eyebrow, description, headerActions, inspector, inspectorLabel = 'Contract & assumptions',
  inspectorTitle = 'Assumptions', inspectorHint, views, workspaceView, onWorkspaceViewChange, wide = false, children,
}: FocusCanvasProps) {
  const id = useId();
  const [localView, setLocalView] = useState<FocusView>('explore');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const view = workspaceView ?? localView;
  const buttons = useRef<Partial<Record<FocusView, HTMLButtonElement | null>>>({});
  const inspectorTrigger = useRef<HTMLButtonElement>(null);
  const inspectorBody = useRef<HTMLElement>(null);
  const closeControl = useRef<HTMLButtonElement>(null);
  const returnTarget = useRef<HTMLElement | null>(null);
  const modal = compact && inspectorOpen;

  useEffect(() => {
    const media = window.matchMedia('(max-width: 760px)');
    const change = () => setCompact(media.matches);
    media.addEventListener('change', change);
    return () => media.removeEventListener('change', change);
  }, []);

  const setView = (next: FocusView) => {
    setLocalView(next);
    onWorkspaceViewChange?.(next);
  };
  const openInspector = () => {
    returnTarget.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setInspectorOpen(true);
    requestAnimationFrame(() => closeControl.current?.focus({ preventScroll: true }));
  };
  const closeInspector = useCallback(() => {
    setInspectorOpen(false);
    requestAnimationFrame(() => {
      const previous = returnTarget.current;
      (previous?.isConnected && previous.getClientRects().length ? previous : inspectorTrigger.current)?.focus({ preventScroll: true });
    });
  }, []);

  useEffect(() => {
    if (!inspectorOpen) return;
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) closeInspector();
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [inspectorOpen, closeInspector]);

  useEffect(() => {
    if (!modal) return;
    const body = document.body;
    const originalOverflow = body.style.overflow;
    body.style.overflow = 'hidden';
    const containFocus = (event: FocusEvent) => {
      if (!inspectorBody.current?.contains(event.target as Node)) closeControl.current?.focus();
    };
    document.addEventListener('focusin', containFocus);
    return () => {
      body.style.overflow = originalOverflow;
      document.removeEventListener('focusin', containFocus);
    };
  }, [modal]);

  const navigateTabs = (event: KeyboardEvent<HTMLButtonElement>, current: FocusView) => {
    const index = VIEW_ORDER.indexOf(current);
    const destination = event.key === 'Home' ? 0 : event.key === 'End' ? VIEW_ORDER.length - 1
      : event.key === 'ArrowRight' ? (index + 1) % VIEW_ORDER.length
      : event.key === 'ArrowLeft' ? (index + VIEW_ORDER.length - 1) % VIEW_ORDER.length : null;
    if (destination === null) return;
    event.preventDefault();
    const next = VIEW_ORDER[destination];
    setView(next);
    buttons.current[next]?.focus();
  };

  const wrapInspectorFocus = (event: KeyboardEvent<HTMLElement>) => {
    if (!modal || event.key !== 'Tab') return;
    const focusable = Array.from(inspectorBody.current?.querySelectorAll<HTMLElement>(
      'button:not(:disabled), input:not(:disabled):not([type=hidden]), select:not(:disabled), summary, textarea:not(:disabled), a[href], [tabindex="0"]',
    ) ?? []).filter(element => element.getClientRects().length > 0);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const target = event.shiftKey && document.activeElement === first ? last
      : !event.shiftKey && document.activeElement === last ? first : null;
    if (!target) return;
    event.preventDefault();
    target.focus();
  };

  return <WorkspaceContext.Provider value={{ id, view, setView, openInspector, closeInspector }}>
    <div className={'focus-canvas' + (wide ? ' focus-canvas--wide' : '')} data-focus-view={view}>
      <header className="focus-canvas__heading">
        <div>
          {eyebrow && <div className="focus-canvas__eyebrow">{eyebrow}</div>}
          {title && <h1>{title}</h1>}
          {description && <p>{description}</p>}
        </div>
        <div className="focus-canvas__header-actions">
          {headerActions}
          {inspector && <button type="button" ref={inspectorTrigger} className="focus-canvas__outline"
            aria-controls={id + '-inspector'} aria-expanded={inspectorOpen}
            onClick={inspectorOpen ? closeInspector : openInspector}>
            <Settings2 size={15} aria-hidden="true"/>{inspectorLabel}
          </button>}
        </div>
      </header>
      <div className="focus-canvas__navigation" role="tablist" aria-label="Instrument views">
        {VIEW_ORDER.map(key => <button type="button" role="tab" ref={element => { buttons.current[key] = element; }} key={key}
          id={id + '-tab-' + key} aria-controls={id + '-panel-' + key} aria-selected={view === key} tabIndex={view === key ? 0 : -1}
          onKeyDown={event => navigateTabs(event, key)} onClick={() => setView(key)}>{views?.[key] ?? VIEW_LABELS[key]}</button>)}
      </div>
      <div className={'focus-canvas__workspace' + (inspectorOpen && inspector ? ' is-inspecting' : '')}>
        <div className="focus-canvas__main">{children}</div>
        {modal && <div className="focus-canvas__backdrop" aria-hidden="true" onClick={closeInspector}/>}
        {inspector && <aside ref={inspectorBody} className="focus-canvas__inspector" hidden={!inspectorOpen}
          id={id + '-inspector'} aria-labelledby={id + '-inspector-heading'} role={modal ? 'dialog' : undefined}
          aria-modal={modal ? true : undefined} onKeyDown={wrapInspectorFocus}>
          <div className="focus-canvas__inspector-heading">
            <h2 id={id + '-inspector-heading'}>{inspectorTitle}</h2>
            <button type="button" ref={closeControl} className="focus-canvas__close" aria-label="Close assumptions" onClick={closeInspector}>
              <X size={18} aria-hidden="true"/>
            </button>
          </div>
          {inspectorHint && <p className="focus-canvas__inspector-hint">{inspectorHint}</p>}
          {inspector}
        </aside>}
      </div>
    </div>
  </WorkspaceContext.Provider>;
}

export function FocusPanel({ view, children }: { view: FocusView; children: ReactNode }) {
  const workspace = useFocusCanvas();
  return <section role="tabpanel" className="focus-canvas__panel" hidden={workspace.view !== view}
    tabIndex={0} id={workspace.id + '-panel-' + view} aria-labelledby={workspace.id + '-tab-' + view}>{children}</section>;
}

export function AssumptionSection({ title, summary, defaultOpen = false, children }: {
  title: string; summary?: ReactNode; defaultOpen?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return <details className="focus-canvas__assumption-section" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary><span>{title}</span>{summary && <small>{summary}</small>}</summary>
    <div className="focus-canvas__assumption-content">{children}</div>
  </details>;
}
