import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { citationFields } from './edition-citation';
import { editionTranslatorProperty } from './presentation';
import { literaryGrain, type LiteraryRow } from './model';

export type EditionIdentityScope = {
  row: LiteraryRow;
  work: string;
  reader: Reader;
  viewer: string | null;
  digest: string;
  realm: string | undefined;
  context: SelectedContext | null | undefined;
};

// A fresh overview must still describe the same printing and the exact link back to this Work.
function printing(page: SubjectPageData, scope: EditionIdentityScope, locale: Locale) {
  const { row, work, reader, viewer, digest, realm, context } = scope;
  const catalogue = page.catalogue;
  const body = subjectBody(page);
  if (
    !body ||
    body.account ||
    page.account ||
    body.subject.id !== row.id ||
    body.subject.type !== row.type ||
    body.subject.context !== (context?.id ?? PAGE_GLOBAL_CONTEXT) ||
    (page.context?.id ?? null) !== (context?.id ?? null) ||
    page.requestedReader !== viewer ||
    subjectPageRealm(page) !== realm ||
    catalogue?.state !== 'released' ||
    catalogue.type !== row.type ||
    catalogue.digest !== digest ||
    !catalogue.definitions ||
    literaryGrain(row.type, catalogue.definitions) !== 'edition'
  )
    return;

  const { statements, creditNames, values } = citationFields({
    subject: body.subject,
    related: body.related,
    definitions: catalogue.definitions,
    directions: catalogue.directions,
    digest,
    reader,
    locale,
  });
  if (
    !statements('schema:exampleOfWork', 'wikibase-item').some(
      ({ id, value }) => id === row.statement.id && value.type === 'value' && value.content === work,
    )
  )
    return;
  return {
    translators: creditNames(editionTranslatorProperty, locale),
    isbns: values('schema:isbn', 'external-id').flatMap((value) =>
      typeof value === 'string' && value.trim() ? [value.trim()] : [],
    ),
  };
}

export function EditionIdentity({ id, scope, locale }: { id: string; scope: EditionIdentityScope; locale: Locale }) {
  const instance = useId();
  const status = useRef<HTMLDivElement>(null);
  const request = subjectPageQuery(scope.row.id, locale, 'overview', scope.realm, scope.viewer);
  const read = useQuery({
    ...request,
    queryKey: ['edition-reading', instance, ...request.queryKey],
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    throwOnError: false,
  });
  const o = { locale };
  const facts =
    read.isSuccess && !read.isFetching && read.data.kind === 'page'
      ? printing(read.data.page, scope, locale)
      : undefined;
  const missing = m.literary_edition_identity_missing({}, o);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm wrap-anywhere">
      <div ref={status} tabIndex={-1} id={id} role="status" className="min-w-0">
        {read.isPending || read.isFetching ? (
          <span className="text-muted-foreground">{m.route_loading_detail({}, o)}</span>
        ) : facts ? (
          <dl className="flex flex-wrap gap-x-5 gap-y-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <dt className="text-muted-foreground">{m.literary_edition_compare_translator({}, o)}</dt>
              <dd>
                <bdi>{facts.translators.length ? new Intl.ListFormat(locale).format(facts.translators) : missing}</bdi>
              </dd>
            </div>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <dt className="text-muted-foreground">ISBN</dt>
              <dd className="tabular-nums">
                <bdi>{facts.isbns.join(' · ') || missing}</bdi>
              </dd>
            </div>
          </dl>
        ) : (
          <span className="text-muted-foreground">{m.literary_edition_identity_unavailable({}, o)}</span>
        )}
      </div>
      {!facts && !read.isPending && !read.isFetching && (
        <Button
          type="button"
          variant="link"
          className="ui-control-sm"
          aria-describedby={id}
          onClick={() => {
            status.current?.focus({ preventScroll: true });
            void read.refetch();
          }}
        >
          {m.subject_section_retry({}, o)}
        </Button>
      )}
    </div>
  );
}
