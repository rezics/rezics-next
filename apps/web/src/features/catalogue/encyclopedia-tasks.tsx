import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import type { locales } from '../../paraglide/runtime.js';

export const taskLink =
  'inline-flex min-h-11 items-center text-primary underline underline-offset-4 focus-visible:outline-2';
const button = 'h-auto min-h-11 max-w-full whitespace-normal wrap-anywhere aria-disabled:opacity-60';

export type EncyclopediaSelection = {
  id: string | undefined;
  locale: (typeof locales)[number];
  reader: string;
  csrfToken: string;
  current(): boolean;
};
export type TaskRequest = {
  data: { id: string; locale: EncyclopediaSelection['locale']; expectedReader: string };
  headers: { 'X-CSRF-Token': string };
  signal: AbortSignal;
};
type Unavailable = { state: 'unavailable' };
type Entry<T> = { id: string; attempt: number; result: T | Unavailable | { state: 'loading' } };

/** Each list has its own opt-in selection. The picker can change without retiring earlier choices. */
export function EncyclopediaTasks<T extends { state: 'ready' }>({
  selection: { id, locale, reader, csrfToken, current },
  headingText,
  scope,
  action,
  guide,
  read,
  children,
}: {
  selection: EncyclopediaSelection;
  headingText: string;
  scope: string;
  action: string;
  guide?: { when(result: T): boolean; text: string };
  read(request: TaskRequest): Promise<T | Unavailable>;
  children(result: T, number: number): ReactNode;
}) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const requests = useRef(new Map<string, AbortController>());
  const sequence = useRef(0);
  const [entries, setEntries] = useState<Entry<T>[]>([]);
  const chosen = entries.some((entry) => entry.id === id);
  const full = entries.length >= 3;
  const options = { locale };

  useLayoutEffect(() => {
    const active = requests.current;
    function abort() {
      for (const request of active.values()) request.abort();
      active.clear();
    }
    function leave() {
      abort();
      setEntries([]);
    }
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      abort();
    };
  }, []);

  async function check(subject: string) {
    if (!current() || !csrfToken) return;
    const active = requests.current;
    if (active.get(subject) || (full && !entries.some((entry) => entry.id === subject))) return;
    const controller = new AbortController();
    active.set(subject, controller);
    const pending: Entry<T> = { id: subject, attempt: ++sequence.current, result: { state: 'loading' } };
    // Drop old links and any visit-only review marks before reading the next snapshot.
    setEntries((rows) =>
      rows.some((row) => row.id === subject)
        ? rows.map((row) => (row.id === subject ? pending : row))
        : [...rows, pending],
    );
    let result: T | Unavailable;
    try {
      result = await read({
        data: { id: subject, locale, expectedReader: reader },
        headers: { 'X-CSRF-Token': csrfToken },
        signal: controller.signal,
      });
    } catch {
      result = { state: 'unavailable' };
    }
    if (active.get(subject) !== controller) return;
    active.delete(subject);
    if (current() && !controller.signal.aborted)
      setEntries((rows) => rows.map((row) => (row === pending ? { ...pending, result } : row)));
  }

  function remove(subject: string) {
    if (!current()) return;
    requests.current.get(subject)?.abort();
    requests.current.delete(subject);
    setEntries((rows) => rows.filter((row) => row.id !== subject));
    heading.current?.focus();
  }

  return (
    <section aria-labelledby={title} className="min-w-0 space-y-2 border-t pt-3 text-sm wrap-anywhere">
      <h3 id={title} ref={heading} tabIndex={-1} className="text-base font-semibold">
        {headingText}
      </h3>
      <p className="max-w-prose leading-relaxed text-muted-foreground">{scope}</p>
      {id ? (
        <Button
          type="button"
          variant="outline"
          className={button}
          disabled={chosen || full}
          focusableWhenDisabled
          onClick={() => void check(id)}
        >
          {chosen ? m.gapnewcomer_added({}, options) : full ? m.gapnewcomer_full({}, options) : action}
        </Button>
      ) : null}
      {guide && entries.some(({ result }) => result.state === 'ready' && guide.when(result)) ? (
        <p className="max-w-prose leading-relaxed">{guide.text}</p>
      ) : null}
      <ol className="divide-y empty:hidden">
        {entries.map(({ id: subject, attempt, result }, index) => (
          <li key={subject} className="min-w-0 space-y-1 py-2">
            <div aria-live="polite">
              <div key={attempt} className="space-y-1">
                {result.state === 'ready' ? (
                  children(result, index + 1)
                ) : (
                  <>
                    <h4 className="font-medium">{m.gapnewcomer_entry({ number: index + 1 }, options)}</h4>
                    <p>
                      {result.state === 'loading'
                        ? m.candidate_loading({}, options)
                        : m.gapnewcomer_failed({}, options)}
                    </p>
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={button}
                disabled={result.state === 'loading'}
                focusableWhenDisabled
                aria-describedby={title}
                onClick={() => void check(subject)}
              >
                {result.state === 'unavailable' ? m.changes_retry({}, options) : m.gapnewcomer_recheck({}, options)}
                <span className="sr-only"> {m.gapnewcomer_entry({ number: index + 1 }, options)}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={button}
                aria-describedby={title}
                onClick={() => remove(subject)}
              >
                {m.gapnewcomer_remove({}, options)}
                <span className="sr-only"> {m.gapnewcomer_entry({ number: index + 1 }, options)}</span>
              </Button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
