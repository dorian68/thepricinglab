import { useState } from 'react';
import type { ReactNode } from 'react';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import { ChevronDown, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

type AssumptionPopoverProps = {
  label: string;
  valueText: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
};

export function AssumptionPopover({ label, valueText, open, onOpenChange, children }: AssumptionPopoverProps) {
  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild>
      <button type="button" className="focus-statement__value" aria-label={label + ': ' + valueText}>
        {valueText}<ChevronDown size={12} aria-hidden="true"/>
      </button>
    </PopoverTrigger>
    <PopoverContent className="focus-statement__popover" align="start" sideOffset={8} collisionPadding={14}
      aria-label={label + ' editor'} onOpenAutoFocus={event => {
        const editor = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>('[data-assumption-primary]');
        if (editor) { event.preventDefault(); editor.focus({ preventScroll: true }); }
      }}>
      <div className="focus-statement__popover-heading">
        <strong>{label}</strong>
        <PopoverPrimitive.Close className="focus-canvas__close" aria-label="Close parameter editor"><X size={16} aria-hidden="true"/></PopoverPrimitive.Close>
      </div>
      {children}
    </PopoverContent>
  </Popover>;
}

export function NumericAssumption({ label, unit, value, min, max, rangeMin = min, rangeMax = max, step, onChange }: {
  label: string; unit: string; value: number; min: number; max: number; rangeMin?: number;
  rangeMax?: number; step: number; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState('');
  const setExact = (raw: string) => {
    setDraft(raw);
    const next = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(next) || next < min || next > max) {
      setError('Enter a value between ' + min + ' and ' + max + ' ' + unit + '.');
      return;
    }
    setError('');
    onChange(next);
  };
  return <>
    <div className="focus-statement__editor-row">
      <input type="range" aria-label={label + ' slider'} min={rangeMin} max={rangeMax} step={step} value={value}
        onChange={event => {
          setDraft(null);
          setError('');
          onChange(event.currentTarget.valueAsNumber);
        }}/>
      <label className="focus-statement__exact">
        <input data-assumption-primary type="number" step="any" min={min} max={max} inputMode="decimal" aria-label={label + ' exact value'}
          aria-invalid={Boolean(error)} value={draft ?? value} onChange={event => setExact(event.currentTarget.value)}/>
        <span aria-hidden="true">{unit}</span>
      </label>
    </div>
    <p className="focus-statement__help" role={error ? 'alert' : undefined}>
      {error || 'Drag the slider or enter an exact number. Valid changes apply immediately.'}
    </p>
  </>;
}
