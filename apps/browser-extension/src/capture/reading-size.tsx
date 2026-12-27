import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Type } from 'lucide-react';
import { useCapture } from './services';

const sizes = ['16', '18', '20', '24'];

export function useReadingSize() {
  const { readerSize, saveReaderSize } = useCapture();
  const [size, set] = useState(() => {
    try {
      const value = readerSize();
      if (value && sizes.includes(value)) return value;
    } catch {
      // A storage restriction should never prevent reading.
    }
    return sizes[0]!;
  });
  const [open, show] = useState(false);
  const [temporary, warn] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);

  return {
    size: Number(size) / 16 + 'rem',
    toggle: (
      <Button
        ref={trigger}
        variant="ghost"
        size="icon-sm"
        className="ui-touch-target"
        aria-label="Text size"
        title="Text size"
        aria-expanded={open}
        onKeyDown={(event) => {
          if (event.key === 'Escape') show(false);
        }}
        onClick={() => show(!open)}
      >
        <Type aria-hidden />
      </Button>
    ),
    options: open && (
      <div
        className="mt-2"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            show(false);
            trigger.current?.focus();
          }
        }}
      >
        <div role="group" aria-label="Text size" className="row">
          <small>Text size</small>
          {sizes.map((value) => (
            <Button
              key={value}
              size="icon-sm"
              variant="ghost"
              className="ui-touch-target"
              aria-pressed={value === size}
              onClick={() => {
                set(value);
                try {
                  saveReaderSize(value);
                  warn(false);
                } catch {
                  warn(true);
                }
              }}
            >
              {value}
            </Button>
          ))}
        </div>
        {temporary && <small role="status">Storage unavailable. Size applies only until you leave this reader.</small>}
      </div>
    ),
  };
}
