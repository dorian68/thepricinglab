import { forwardRef, useState, type ComponentPropsWithoutRef } from 'react';
import { Input } from '@/components/ui/input';

type InputProps = ComponentPropsWithoutRef<typeof Input>;

const NumberInput = forwardRef<HTMLInputElement, InputProps & { value: number }>(
  function NumberInput({ value, onChange, onBlur, ...props }, ref) {
    const [draft, setDraft] = useState<string | null>(null);
    const matchesValue = draft !== null && Number(draft) === value;

    // A preset or a programmatic edit can replace the value during an edit.
    if (draft !== null && !matchesValue) setDraft(null);

    return (
      <Input
        {...props}
        ref={ref}
        value={matchesValue ? draft : value}
        onChange={event => {
          // Keep the browser's editing text while the tool receives its usual number.
          setDraft(event.currentTarget.value);
          onChange?.(event);
        }}
        onBlur={event => {
          setDraft(null);
          onBlur?.(event);
        }}
      />
    );
  },
);

const ToolInput = forwardRef<HTMLInputElement, InputProps>(function ToolInput(props, ref) {
  if (props.type === 'number' && typeof props.value === 'number' && !props.readOnly && props.onChange) {
    return <NumberInput {...props} value={props.value} ref={ref} />;
  }
  return <Input {...props} ref={ref} />;
});

export default ToolInput;
