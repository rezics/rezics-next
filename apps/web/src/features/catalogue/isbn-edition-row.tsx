import { useEffect, useId, useState, type ReactNode } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import type { IsbnEdition } from '../../books/catalogue/isbn-intake';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { websiteSignInHref } from '../../session/return-target';
import { subjectHref } from '../../subject/subject-href';
import { taskLink } from './encyclopedia-tasks';
import { currentIsbnEdition, IsbnEditionFacts } from './isbn-edition-facts';
import type { SourcesResult } from './subject-sources';
import { loadSubjectSources, readCurrentSubjectSources } from './subject-sources-actions';

export type IsbnComparisonVisit = {
  isbn: string;
  locale: Locale;
  reader: string | null;
  guest: boolean;
  csrf: string;
  current(): boolean;
};
const open = { target: '_blank', rel: 'noopener noreferrer', className: taskLink };

type BookChoice = {
  locale: Locale;
  isbn: string;
  title: ReactNode;
  copy: ReactNode;
};

/** Books compares the same public facts, with its own reading and copy destinations. */
export function IsbnEditionRow({
  edition,
  number,
  visit,
  retry,
}: {
  edition: IsbnEdition;
  number: number;
  visit: IsbnComparisonVisit | BookChoice;
  retry: () => void;
}) {
  const { locale, isbn } = visit;
  const choice = 'copy' in visit ? visit : undefined;
  const editor = 'reader' in visit ? visit : undefined;
  const current = editor?.current;
  const reader = editor?.reader;
  const csrf = editor?.csrf ?? '';
  const o = { locale };
  const id = useId();
  const [show, setShow] = useState(false);
  const [reading, setReading] = useState<SourcesResult>();
  useEffect(() => {
    if (!show || current?.() === false) return;
    const operation = new AbortController();
    const reading = reader
      ? readCurrentSubjectSources({
          data: { id: edition.id, locale, expectedReader: reader },
          headers: { 'X-CSRF-Token': csrf },
          signal: operation.signal,
        })
      : loadSubjectSources({ data: { id: edition.id, locale }, signal: operation.signal });
    void reading
      .catch((): SourcesResult => ({ kind: 'unavailable' }))
      .then((result) => {
        if (!operation.signal.aborted && current?.() !== false) setReading(result);
      });
    return () => operation.abort();
  }, [show, edition.id, locale, reader, csrf, current]);
  const page = currentIsbnEdition(reading, edition.id, isbn);
  const viewer = page?.viewer;
  const guest = editor?.guest;
  const failed = reading && !page;
  const allowed =
    viewer?.state === 'signed-in' &&
    viewer.actions.state === 'available' &&
    viewer.actions.actions.some(
      (item) => item.action === 'statement:propose' && item.operations.includes('subject.propose'),
    );
  const title = page?.title.text || edition.label || m.subject_value_unlabelled({}, o);
  const label = m.gapnewcomer_entry({ number }, o);
  const tab = (
    <span className="sr-only">
      {' '}
      {label} · {m.catalogue_context_new_tab({}, o)}
    </span>
  );
  const edit = page && page.href + '/edit';
  return (
    <li data-isbn-edition={edition.id} className="min-w-0 space-y-2 border-t py-3 text-sm wrap-anywhere">
      <div className="flex flex-wrap items-center gap-x-3">
        <span className="text-muted-foreground">{label}</span>
        {!failed && (
          <h3 className="me-auto text-base font-semibold">
            {choice?.title ?? (
              <a {...open} href={page?.href ?? subjectHref(edition, locale).href}>
                <bdi>{title}</bdi>
                {tab}
              </a>
            )}
          </h3>
        )}
      </div>
      <Button
        className="ui-control-sm w-full justify-start"
        variant="outline"
        size="sm"
        type="button"
        aria-expanded={failed ? undefined : show}
        aria-controls={id}
        onClick={() => {
          if (failed) return retry();
          setShow(!show);
          setReading(undefined);
        }}
      >
        {failed ? m.sources_retry({}, o) : m.changes_current({}, o)}
        <span className="sr-only"> {label}</span>
      </Button>
      <div id={id} className="space-y-2" hidden={!show}>
        {show &&
          (!reading ? (
            <p role="status">{m.library_copy_lookup_loading({}, o)}</p>
          ) : !page ? (
            <p role="status">{reading.kind === 'ready' ? m.changes_conflict({}, o) : m.sources_unavailable({}, o)}</p>
          ) : (
            <>
              <IsbnEditionFacts page={page} locale={locale} />
              {editor && (
                <div className="flex flex-wrap items-center gap-x-4">
                  <a {...open} href={page.sourcesHref}>
                    {m.wikientry_sources({}, o)}
                    {tab}
                  </a>
                  {!guest && !allowed && (
                    <span className="text-muted-foreground">
                      {viewer?.actions.state === 'available'
                        ? m.sources_correction_denied({}, o)
                        : m.sources_actions_unavailable({}, o)}
                    </span>
                  )}
                  {edit && (guest || allowed) && (
                    <a {...open} href={guest ? websiteSignInHref(edit) : edit}>
                      {m.correction_title({}, o)}
                      {tab}
                    </a>
                  )}
                </div>
              )}
            </>
          ))}
      </div>
      {!failed && choice?.copy}
    </li>
  );
}
