import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../paraglide/messages.js';
import type { SourceUpdatesReadResult } from './source-updates-contract';
import type { StatementInput } from './statement-editor-contract';

/** Read on explicit request. The reported date describes the upstream page, not the fact being edited. */
export function ReportedSourceCitation({
  locale,
  read,
  references,
  cite,
}: {
  locale: string;
  read: (signal: AbortSignal) => Promise<SourceUpdatesReadResult>;
  references: StatementInput['references'];
  cite: (event: MouseEvent<HTMLButtonElement>, url: string) => void;
}) {
  const o = { locale: locale as never };
  const id = useId();
  const active = useRef<AbortController | null>(null);
  const [reading, setReading] = useState<SourceUpdatesReadResult | { kind: 'loading' }>();
  useLayoutEffect(() => () => active.current?.abort(), []);
  async function toggle() {
    active.current?.abort();
    if (reading) {
      setReading(undefined);
      return;
    }
    const operation = new AbortController();
    active.current = operation;
    setReading({ kind: 'loading' });
    const next = await read(operation.signal).catch((): SourceUpdatesReadResult => ({ kind: 'unavailable' }));
    if (!operation.signal.aborted) setReading(next);
  }
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="ui-control w-full justify-start"
        aria-expanded={!!reading}
        aria-controls={id}
        onClick={toggle}
      >
        {m.sources_updates_title({}, o)}
      </Button>
      <div id={id} className="min-w-0 text-sm" hidden={!reading}>
        {reading &&
          (reading.kind === 'ready' && reading.reports.length ? (
            <ul className="divide-y">
              {reading.reports.map(({ id, sourceModifiedOn, evidenceUrl }) => {
                const used = references.some((group) =>
                  group.parts.some(
                    (part) =>
                      part.property.id === 'schema:url' &&
                      part.value.type === 'value' &&
                      part.value.content === evidenceUrl,
                  ),
                );
                return (
                  <li key={id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
                    <div className="min-w-0 flex-1 basis-72">
                      <p className="text-muted-foreground">
                        {m.sources_updates_date({}, o)}{' '}
                        <time className="whitespace-nowrap" dir="ltr">
                          {sourceModifiedOn}
                        </time>
                      </p>
                      <a
                        href={evidenceUrl}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex ui-touch-target min-h-9 max-w-full items-center text-primary underline underline-offset-4"
                      >
                        <bdi dir="ltr" className="wrap-anywhere">
                          {evidenceUrl}
                        </bdi>
                        <span className="sr-only">{m.catalogue_context_new_tab({}, o)}</span>
                      </a>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      className="ui-control"
                      disabled={used || references.length >= 16}
                      onClick={(event) => cite(event, evidenceUrl)}
                    >
                      {used ? m.correction_url_cited({}, o) : m.correction_use_url({}, o)}
                      <span className="sr-only"> {evidenceUrl}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p role="status">
              {reading.kind === 'loading'
                ? m.sources_updates_loading({}, o)
                : reading.kind === 'ready'
                  ? m.sources_updates_empty({}, o)
                  : reading.kind === 'missing'
                    ? m.sources_updates_missing({}, o)
                    : m.sources_updates_unavailable({}, o)}
            </p>
          ))}
      </div>
    </>
  );
}
