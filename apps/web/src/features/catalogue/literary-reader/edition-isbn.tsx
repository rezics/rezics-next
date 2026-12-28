import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { useQuery } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { BOOK_ISBN_INPUT_LIMIT, catalogueIsbn, normalizeBookIsbn } from '../../../books/catalogue/isbn-intake';
import { readBookIsbn } from '../../../books/catalogue/server';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { browserSessionOwner } from '../../../session/browser-state';
import { referenceId } from '../../../subject/pasted-reference';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText } from '../../pages/shared';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { editionDescriptionLabel } from '../../pages/work-description';
import { citationFields } from './edition-citation';
import type { EditionPick } from './edition-filter-visit';
import type { EditionIdentityScope } from './edition-identity';
import { literaryGrain } from './selection';
import { editionTranslatorProperty } from './presentation';

type Scope = Omit<EditionIdentityScope, 'row'> & { locale: string };
type Picker = {
  scope: Scope;
  picks: EditionPick[];
  keep: (edition: Omit<EditionPick, 'returnTo'>) => void;
};
const workProperty = 'schema:exampleOfWork';
const type = 'bf:Instance';
const fresh = {
  retry: false,
  gcTime: 0,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
  throwOnError: false,
} as const;

// An ISBN hit supplies only an ID. Verify the printing and one exact, disclosed link in the current release.
function verify(page: SubjectPageData, id: string, isbn: string, scope: Scope) {
  const { reader, digest, viewer, context, locale, work } = scope;
  const catalogue = page.catalogue;
  const body = subjectBody(page);
  if (
    !body ||
    body.account ||
    page.account ||
    page.subject !== id ||
    id === work ||
    body.subject.type !== type ||
    body.subject.release !== digest ||
    body.subject.context !== PAGE_GLOBAL_CONTEXT ||
    (page.context?.id ?? null) !== (context?.id ?? null) ||
    (page.context && page.context.population.kind !== 'global') ||
    subjectPageRealm(page) !== undefined ||
    page.requestedReader !== viewer ||
    catalogue?.state !== 'released' ||
    catalogue.type !== type ||
    catalogue.digest !== digest ||
    !catalogue.definitions ||
    literaryGrain(type, catalogue.definitions) !== 'edition' ||
    !catalogue.directions?.some(
      (d) => d.property === workProperty && d.direction === 'forward' && d.state === 'admitted' && d.release === digest,
    )
  )
    return;
  const { subject, related, summary } = body;
  const fields = citationFields({
    subject,
    related,
    definitions: catalogue.definitions,
    directions: catalogue.directions,
    digest,
    reader,
    locale,
  });
  if (!fields.values('schema:isbn', 'external-id').some((v) => typeof v === 'string' && normalizeBookIsbn(v) === isbn))
    return;
  // Counts are sparse by disclosure policy. Uniqueness comes from the released single-valued
  // property and one unambiguous statement, never from treating an omitted count as a total.
  const count = subject.relationCounts?.[workProperty];
  const [link] = fields.statements(workProperty, 'wikibase-item');
  if (
    catalogue.definitions.properties[workProperty]?.multivalued !== false ||
    subject.resolution?.[workProperty] !== undefined ||
    subject.resolution?.['schema:isbn'] !== undefined ||
    (count !== undefined && count !== 1) ||
    subject.statements[workProperty]?.length !== 1 ||
    !link?.id ||
    link.value.type !== 'value' ||
    typeof link.value.content !== 'string' ||
    !referenceId.test(link.value.content)
  )
    return;
  if (link.value.content !== work) return related[link.value.content] ? 'other' : undefined;
  const title = pageText(subject.labels, locale);
  const description =
    summary?.id === id && summary.type === type && editionDescriptionLabel(summary.description, title.text);
  const notes = [
    description,
    ...fields.creditNames(editionTranslatorProperty, locale),
    fields.published()?.['date-parts'][0]?.[0],
  ]
    .filter(Boolean)
    .join(' · ');
  return { membership: link.id, title, notes };
}

function Match({ id, isbn, scope, picks, keep }: Picker & { id: string; isbn: string }) {
  const { locale, viewer } = scope;
  const o = { locale: locale as Locale };
  const instance = useId();
  const request = subjectPageQuery(id, locale, 'overview', undefined, viewer);
  const read = useQuery({
    ...request,
    ...fresh,
    queryKey: ['edition-isbn', instance, isbn, ...request.queryKey],
    select: (result) => (result.kind === 'page' ? (verify(result.page, id, isbn, scope) ?? null) : null),
  });
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const match = read.data;
  if (read.isPending) return <li>{m.candidate_loading({}, o)}</li>;
  if (read.isError || !match) return <li>{m.literary_edition_isbn_unverified({}, o)}</li>;
  if (match === 'other') return <li>{m.literary_edition_isbn_other({}, o)}</li>;
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 border-s-2 border-border ps-3">
      <div id={instance} className="min-w-0 flex-1 basis-48 wrap-anywhere">
        <span lang={match.title.lang} className="font-medium">
          {match.title.text || m.subject_value_unlabelled({}, o)}
        </span>
        <div className="text-muted-foreground">{match.notes}</div>
      </div>
      {picks.some((item) => item.id === id) ? (
        m.library_copy_compare_selected({}, o)
      ) : (
        <Button
          type="button"
          variant="secondary"
          className="ui-control max-w-full whitespace-normal"
          aria-describedby={instance}
          disabled={read.isFetching}
          onClick={async () => {
            const revision = browserSessionOwner.getSnapshot().revision;
            const current = await read.refetch();
            if (
              !mounted.current ||
              revision !== browserSessionOwner.getSnapshot().revision ||
              !current.isSuccess ||
              !current.data ||
              current.data === 'other' ||
              current.data.membership !== match.membership ||
              current.data.title.text !== match.title.text ||
              current.data.notes !== match.notes
            )
              return;
            keep({ id, type, membership: match.membership });
          }}
        >
          {read.isFetching ? m.candidate_loading({}, o) : m.literary_edition_keep({}, o)}
        </Button>
      )}
    </li>
  );
}

function Results({ isbn, ...picker }: Picker & { isbn: string }) {
  const locale = picker.scope.locale as Locale;
  const o = { locale };
  const lookup = useQuery({
    ...fresh,
    queryKey: ['edition-isbn-lookup', useId(), isbn, locale],
    queryFn: ({ signal }) => readBookIsbn(isbn, locale, signal),
  });
  if (lookup.isPending) return m.candidate_loading({}, o);
  if (lookup.isError || lookup.data.state !== 'ready') return m.library_copy_lookup_unavailable({}, o);
  const { editions, complete } = lookup.data;
  // Match the public service's ceiling even on an unexpected response. No adjacent window reads.
  if (!complete || editions.length > 8) return m.subject_compare_incomplete({}, o);
  const ids = [...new Set(editions.map(({ id }) => id.toLowerCase()))];
  if (!ids.length) return m.cite_intake_none({}, o);
  if (!ids.every((id) => referenceId.test(id))) return m.library_copy_lookup_unavailable({}, o);
  return (
    <>
      {ids.length > 1 && <p>{m.literary_edition_isbn_multiple({}, o)}</p>}
      <ol className="space-y-3">
        {ids.map((id) => (
          <Match key={id} id={id} isbn={isbn} {...picker} />
        ))}
      </ol>
    </>
  );
}

export function EditionIsbn(props: Picker) {
  const o = { locale: props.scope.locale as Locale };
  const [input, setInput] = useState('');
  const [attempt, setAttempt] = useState(0);
  const isbn = catalogueIsbn(input);
  return (
    <form
      className="max-w-xl space-y-2 text-sm"
      onSubmit={(event) => {
        event.preventDefault();
        setAttempt((n) => n + 1);
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          className="min-w-0 flex-1 basis-36 sm:max-w-72"
          maxLength={BOOK_ISBN_INPUT_LIMIT}
          autoComplete="off"
          placeholder={m.books_catalogue_isbn({}, o)}
          aria-label={m.books_catalogue_isbn({}, o)}
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setAttempt(0);
          }}
        />
        <Button className="ui-control" type="submit" variant="outline" disabled={!input.trim()}>
          {m.cite_intake_check({}, o)}
        </Button>
      </div>
      <div aria-live="polite">
        {attempt > 0 && (isbn ? <Results key={attempt} isbn={isbn} {...props} /> : m.cite_intake_isbn({}, o))}
      </div>
    </form>
  );
}
