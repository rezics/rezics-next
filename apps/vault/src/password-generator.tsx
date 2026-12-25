import { useRef, useState, type ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Label } from '@rezics/ui/shadcn/label';
import { NativeSelect } from '@rezics/ui/shadcn/native-select';
import { Field } from './ui';
import { items } from './messages';

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

function password(length: number, symbols: string) {
  const alphabet = letters + symbols;
  // Reject the incomplete tail of each byte range so custom alphabets stay uniform.
  const limit = 256 - (256 % alphabet.length);
  const bytes = new Uint8Array(length);
  for (;;) {
    let result = '';
    while (result.length < length) {
      crypto.getRandomValues(bytes);
      for (const byte of bytes) {
        if (byte < limit) result += alphabet[byte % alphabet.length];
        if (result.length === length) break;
      }
    }
    if (
      /[A-Z]/.test(result) &&
      /[a-z]/.test(result) &&
      /[0-9]/.test(result) &&
      (!symbols || /[^A-Za-z0-9]/.test(result))
    )
      return result;
  }
}

export function PasswordGenerator({
  children,
  enabled = true,
  disabled,
  generated,
  generate,
}: {
  children: ReactNode;
  enabled?: boolean;
  disabled: boolean;
  generated: boolean;
  generate: (secret: string) => void;
}) {
  const options = useRef<HTMLDetailsElement>(null);
  const [used, setUsed] = useState<string>();
  const [length, resize] = useState(24);
  const [symbols, allow] = useState('-_');
  const alphabet = [...new Set(symbols)].join('');
  const key = length + alphabet;
  const invalid = /[^!-~]|[A-Za-z0-9]/.test(symbols);
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-center gap-2">
        {children}
        {enabled && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ui-control-sm"
            disabled={disabled || invalid}
            onClick={() => {
              generate(password(length, alphabet));
              setUsed(key);
              if (options.current) options.current.open = false;
            }}
          >
            {items.generate}
          </Button>
        )}
      </div>
      {enabled && (
        <NativeDisclosure ref={options} label={`Generator options · ${length} characters`}>
          <div className="grid gap-2">
            <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-end gap-3">
              <Label className="grid gap-2">
                Length
                <NativeSelect disabled={disabled} value={length} onChange={(e) => resize(Number(e.target.value))}>
                  {Array.from({ length: 53 }, (_, i) => (
                    <option key={i}>{i + 12}</option>
                  ))}
                </NativeSelect>
              </Label>
              <Field
                label="Allowed symbols"
                disabled={disabled}
                value={symbols}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                onChange={(e) => allow(e.target.value)}
                placeholder="None"
              />
            </div>
            {invalid && <p role="alert">Use punctuation only, such as !@#. Remove letters, digits and spaces.</p>}
            <p className="text-sm text-muted-foreground">
              Includes uppercase, lowercase, digits and at least one allowed symbol. Clear symbols to skip them.
            </p>
          </div>
        </NativeDisclosure>
      )}
      {enabled && generated && used && used !== key && (
        <p role="status" className="text-sm">
          Options changed. Generate again to apply them.
        </p>
      )}
    </div>
  );
}
