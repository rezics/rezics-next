import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactElement } from 'react';
import { canSaveCounts, stageCountEstimate } from '../features/catalogue/book-counts';
import type { EditorRead } from '../features/catalogue/statement-edit-application';
import type { CountSuggestion } from '../features/catalogue/subject-facts-view';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { hostedBookHref } from './reader/address';
import { readOpeningContents } from './reader/opening-contents-read';
import { estimateLabel } from './reader/estimates';
import { sameOpeningEstimate } from './reader/estimate-comparison';
import { selectedOpeningEstimate } from './reader/opening-estimate';

/** Only a deliberate choice in this browser can request an estimate comparison. */
export function OpeningCountReview({
  selection,
  subjectUrl,
  id,
  type,
  reader,
  property,
  locale,
  read,
  children,
}: {
  selection: string;
  subjectUrl: string;
  id: string;
  type: string;
  reader: string | undefined;
  property: string | undefined;
  locale: Locale;
  read: EditorRead;
  children: (suggestion: CountSuggestion) => ReactElement;
}) {
  const selected = () => selectedOpeningEstimate(selection, id, property, reader, locale);
  const choice = selected();
  const draft = useMemo(() => {
    if (
      !choice ||
      choice.type !== type ||
      !read.ok ||
      read.public.subject.id !== id ||
      read.public.subject.type !== type ||
      !canSaveCounts(read)
    )
      return null;
    return stageCountEstimate(read, choice.property, choice.amount);
  }, [choice, type, read, id]);

  async function verify(signal?: AbortSignal) {
    if (!choice || selected() !== choice) return false;
    const { source } = choice;
    const latest = await readOpeningContents({
      data: {
        catalogueId: source.catalogueId,
        revisionId: source.revisionId,
        locale,
        viewer: { kind: 'session', subject: source.reader },
      },
      ...(signal && { signal }),
    });
    return selected() === choice && sameOpeningEstimate(source, latest);
  }
  const observation = useQuery({
    queryKey: ['opening-count-review', selection, id, property, locale, reader],
    enabled: !!draft,
    queryFn: ({ signal }) => verify(signal),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    gcTime: 0,
    staleTime: 0,
  });
  const options = { locale };
  if (!choice)
    return (
      <p role="alert" className="p-6">
        {m.book_count_refresh({}, options)}{' '}
        <a className="ui-control inline-flex items-center underline underline-offset-4" href={subjectUrl}>
          {m.candidate_view_public({}, options)}
        </a>
      </p>
    );
  const { source } = choice;
  const back = (
    <a
      className="ui-control inline-flex items-center underline underline-offset-4"
      href={hostedBookHref(source.catalogueId, locale, { view: 'opening' })}
    >
      {m.arc_opening_latest({}, options)}
    </a>
  );
  const stale = (
    <div role="alert">
      {m.book_count_refresh({}, options)} {back}
    </div>
  );
  if (!draft)
    return (
      <div role="alert" className="p-6">
        {m.changes_correction_denied({}, options)} {back}
      </div>
    );
  if (observation.isLoading || observation.isFetching)
    return (
      <p role="status" className="p-6">
        {m.candidate_loading({}, options)}
      </p>
    );
  if (observation.data !== true || observation.isError) return <div className="p-6">{stale}</div>;

  const at = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(source.observedAt);
  const note = (
    <div className="space-y-1 text-sm wrap-anywhere">
      <p className="font-medium">
        <a
          className="underline underline-offset-4"
          href={hostedBookHref(source.catalogueId, locale, { view: 'opening', openingRevision: source.revisionId })}
        >
          <bdi>{source.title}</bdi>
        </a>
        {' · '}
        {estimateLabel(choice.property, choice.amount, locale)}
      </p>
      <p className="max-w-prose text-muted-foreground">{m.book_count_snapshot({ at }, options)}</p>
      {!!draft.baseline?.references.length && !draft.statement.references.length && (
        <p className="max-w-prose text-muted-foreground">{m.book_count_sources({}, options)}</p>
      )}
    </div>
  );
  return children({
    draft,
    note,
    stale,
    verify: async (current) =>
      current.public.subject.id === choice.target && current.public.subject.type === choice.type && verify(),
  });
}
