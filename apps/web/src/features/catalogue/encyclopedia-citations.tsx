import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import type { locales } from '../../paraglide/runtime.js';
import { readCitationTasks, type CitationReading } from './encyclopedia-citation-actions';

type Entry = { id: string; result: CitationReading | { state: 'loading' } };
const link = 'inline-flex min-h-11 items-center text-primary underline underline-offset-4 focus-visible:outline-2';
const button = 'h-auto min-h-10 max-w-full whitespace-normal wrap-anywhere';

/** The search selection can change without dropping entries explicitly added during this visit. */
export function EncyclopediaCitations({
  id,
  locale,
  reader,
  csrfToken,
  current,
}: {
  id: string | undefined;
  locale: (typeof locales)[number];
  reader: string;
  csrfToken: string;
  current(): boolean;
}) {
  const title = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const requests = useRef(new Map<string, AbortController>());
  const [entries, setEntries] = useState<Entry[]>([]);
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
    const pending: Entry = { id: subject, result: { state: 'loading' } };
    // Rechecking discards every old task and link before reading current proposal authority.
    setEntries((rows) =>
      rows.some((row) => row.id === subject)
        ? rows.map((row) => (row.id === subject ? pending : row))
        : [...rows, pending],
    );
    let result: CitationReading;
    try {
      result = await readCitationTasks({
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
      setEntries((rows) => rows.map((row) => (row === pending ? { id: subject, result } : row)));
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
        {m.gapnewcomer_title({}, options)}
      </h3>
      <p className="max-w-prose leading-relaxed text-muted-foreground">{m.gapnewcomer_scope({}, options)}</p>
      {id ? (
        <Button
          type="button"
          variant="outline"
          className={button}
          disabled={chosen || full}
          onClick={() => void check(id)}
        >
          {chosen
            ? m.gapnewcomer_added({}, options)
            : full
              ? m.gapnewcomer_full({}, options)
              : m.gapnewcomer_check({}, options)}
        </Button>
      ) : null}
      {entries.some(({ result }) => result.state === 'ready' && result.tasks.length) ? (
        <p className="max-w-prose leading-relaxed">{m.gapnewcomer_guide({}, options)}</p>
      ) : null}
      <ol className="divide-y empty:hidden">
        {entries.map(({ id: subject, result }, index) => (
          <li key={subject} className="min-w-0 space-y-1 py-2">
            <div role="status" className="space-y-1">
              <h4 className="font-medium">
                {result.state === 'ready' ? (
                  <bdi lang={result.title.lang}>{result.title.text}</bdi>
                ) : (
                  m.gapnewcomer_entry({ number: index + 1 }, options)
                )}
              </h4>
              {result.state === 'loading' && <p>{m.candidate_loading({}, options)}</p>}
              {result.state === 'unavailable' && <p>{m.gapnewcomer_failed({}, options)}</p>}
              {result.state === 'ready' && !result.tasks.length && <p>{m.gapnewcomer_empty({}, options)}</p>}
              {result.state === 'ready' && result.tasks.length > 0 && (
                <p>
                  {m.gapnewcomer_reason({}, options)}{' '}
                  {result.permission === 'denied' && m.sources_correction_denied({}, options)}
                  {result.permission === 'unavailable' && m.sources_actions_unavailable({}, options)}
                </p>
              )}
            </div>
            {result.state === 'ready' && result.tasks.length > 0 && (
              <ul className="border-s-2 ps-3">
                {result.tasks.map((task) => (
                  <li key={task.inspect} className="flex flex-wrap items-center gap-x-3">
                    <span className="me-auto">
                      <bdi lang={task.field.lang}>{task.field.text}</bdi>
                      <span className="ms-2 text-xs text-muted-foreground">
                        {m.changes_revision({ revision: task.revision }, options)}
                      </span>
                    </span>
                    <a className={link} href={task.inspect} target="_blank" rel="noopener noreferrer">
                      {m.value_why({}, options)}
                      <span className="sr-only">
                        {' '}
                        {task.field.text} · {m.catalogue_context_new_tab({}, options)}
                      </span>
                    </a>
                    {task.propose && (
                      <a className={link} href={task.propose} target="_blank" rel="noopener noreferrer">
                        {m.correction_title({}, options)}
                        <span className="sr-only">
                          {' '}
                          {task.field.text} · {m.catalogue_context_new_tab({}, options)}
                        </span>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className={button}
                disabled={result.state === 'loading'}
                onClick={() => void check(subject)}
              >
                {result.state === 'unavailable' ? m.changes_retry({}, options) : m.gapnewcomer_recheck({}, options)}
              </Button>
              <Button type="button" size="sm" variant="ghost" className={button} onClick={() => remove(subject)}>
                {m.gapnewcomer_remove({}, options)}
              </Button>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
