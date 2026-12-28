import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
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
  return {
    size: Number(size) / 16 + 'rem',
    open,
    toggle: (
      <Popover open={open} onOpenChange={show}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              className="ui-touch-target"
              aria-label="Text size"
              title="Text size"
            />
          }
        >
          <Type aria-hidden />
        </PopoverTrigger>
        <PopoverContent aria-label="Text size" align="end" className="w-auto max-w-[calc(100vw-2rem)] p-2">
          <div role="group" aria-label="Text size" className="flex flex-wrap items-center gap-2">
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
          {temporary && (
            <small role="status">Storage unavailable. Size applies only until you leave this reader.</small>
          )}
        </PopoverContent>
      </Popover>
    ),
  };
}
