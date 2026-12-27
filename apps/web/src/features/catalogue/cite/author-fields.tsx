import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Plus } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { authorLimit, type Author } from './authors';
import { OrderActions } from './order-actions';
import { line } from './format';

export function AuthorFields({
  entries,
  locale,
  change,
  conflict,
  oversized,
}: {
  entries: Author[];
  locale: Locale;
  change: (entries: Author[]) => void;
  conflict: boolean;
  oversized: boolean;
}) {
  const o = { locale };
  const warning = useId();
  const region = useRef<HTMLDivElement>(null);
  const focus = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (focus.current === null) return;
    const fields = region.current?.querySelectorAll('fieldset');
    const target = fields?.[focus.current]?.querySelector('input') ?? region.current?.querySelector('button');
    target?.focus();
    focus.current = null;
  }, [entries]);
  function update(next: Author[], index: number) {
    focus.current = Math.max(0, Math.min(index, next.length - 1));
    change(next);
  }
  function move(index: number, to: number) {
    const next = [...entries];
    next.splice(to, 0, ...next.splice(index, 1));
    update(next, to);
  }
  return (
    <div data-author-fields ref={region} className="grid min-w-0 gap-2 text-sm">
      {!conflict && entries.length > 0 && <p className="text-muted-foreground">{m.cite_author_scope({}, o)}</p>}
      {conflict && <p role="alert">{m.cite_author_conflict({}, o)}</p>}
      {entries.map((author, index) => {
        const label = m.cite_author_number({ number: index + 1 }, o);
        function field(key: 'family' | 'given' | 'literal', value: string, title: string) {
          return (
            <label className="grid min-w-0 gap-1 font-medium">
              {title}
              <Input
                dir="auto"
                autoComplete="off"
                required
                maxLength={1025}
                value={value}
                readOnly={conflict}
                aria-invalid={oversized || (!!value && !line(value))}
                aria-describedby={oversized ? warning : undefined}
                onChange={(event) =>
                  change(
                    entries.map((entry, i) => (i === index ? { ...entry, [key]: event.currentTarget.value } : entry)),
                  )
                }
              />
            </label>
          );
        }
        return (
          <fieldset key={index} className="grid min-w-0 gap-1 border-t">
            <legend className="sr-only">{label}</legend>
            <div className="flex flex-wrap items-center gap-1">
              <span className="me-auto font-medium">{label}</span>
              <OrderActions
                locale={locale}
                index={index}
                length={entries.length}
                label={'· ' + label}
                move={move}
                remove={(i) =>
                  update(
                    entries.filter((_, n) => i !== n),
                    i,
                  )
                }
              />
            </div>
            {'literal' in author ? (
              field('literal', author.literal, m.cite_author_literal({}, o))
            ) : (
              <div className="grid min-w-0 grid-cols-2 gap-2">
                {field('family', author.family, m.cite_author_family({}, o))}
                {field('given', author.given, m.cite_author_given({}, o))}
              </div>
            )}
          </fieldset>
        );
      })}
      {!conflict &&
        !oversized &&
        (entries.length < authorLimit ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="ui-control-sm"
              size="sm"
              onClick={() => update([...entries, { family: '', given: '' }], entries.length)}
            >
              <Plus aria-hidden />
              {m.cite_author_add({}, o)}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="ui-control-sm"
              size="sm"
              onClick={() => update([...entries, { literal: '' }], entries.length)}
            >
              <Plus aria-hidden />
              {m.cite_author_single({}, o)}
            </Button>
          </div>
        ) : (
          <p role="status">{m.cite_author_limit({ limit: authorLimit }, o)}</p>
        ))}
      {oversized && (
        <p id={warning} role="alert">
          {m.cite_author_size({}, o)}
        </p>
      )}
    </div>
  );
}
