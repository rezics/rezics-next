import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { Button } from '@rezics/ui/shadcn/button';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, type ReactNode } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { referenceId } from '../../../subject/pasted-reference';
import type { Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { citationFields } from './edition-citation';
import { editionTranslatorProperty } from './presentation';
import { literaryGrain, type LiteraryRow } from './model';

export type EditionIdentityScope = {
  row: Pick<LiteraryRow, 'id' | 'type'> & Partial<Pick<LiteraryRow, 'statement'>>;
  work: string;
  reader: Reader;
  viewer: string | null;
  digest: string;
  realm: string | undefined;
  context: SelectedContext | null | undefined;
};

// Search and ISBN supply IDs, not inverse membership statements. Resolve a single disclosed Work link.
export function editionSearchIdentity(
  page: SubjectPageData,
  id: string,
  scope: Omit<EditionIdentityScope, 'row'> & { locale: string },
) {
  const { reader, digest, viewer, context, locale, work } = scope;
  const type = 'bf:Instance';
  const workProperty = 'schema:exampleOfWork';
  const catalogue = page.catalogue;
  const body = subjectBody(page);
  if (
    !body ||
    body.account ||
    page.account ||
    page.subject !== id ||
    id === work ||
    body.subject.id !== id ||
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
  const { subject, related } = body;
  const fields = citationFields({
    subject,
    related,
    definitions: catalogue.definitions,
    directions: catalogue.directions,
    digest,
    reader,
    locale,
  });
  // Counts are sparse by disclosure policy. Uniqueness comes from the released single-valued
  // property and one unambiguous statement, never from treating an omitted count as a total.
  const count = subject.relationCounts?.[workProperty];
  const [link] = fields.statements(workProperty, 'wikibase-item');
  if (
    catalogue.definitions.properties[workProperty]?.multivalued !== false ||
    subject.resolution?.[workProperty] !== undefined ||
    (count !== undefined && count !== 1) ||
    subject.statements[workProperty]?.length !== 1 ||
    !link?.id ||
    link.value.type !== 'value' ||
    typeof link.value.content !== 'string' ||
    !referenceId.test(link.value.content)
  )
    return;
  if (link.value.content !== work && !related[link.value.content]) return;
  return {
    body,
    fields,
    link,
    definitions: catalogue.definitions,
    membership: link.id,
    sameWork: link.value.content === work,
  };
}

// A fresh overview must still describe the same printing and the exact link back to this Work.
function printing(page: SubjectPageData, scope: EditionIdentityScope, locale: Locale) {
  const { row, work, reader, viewer, digest, realm, context } = scope;
  if (!row.statement) {
    const match = editionSearchIdentity(page, row.id, { ...scope, locale });
    if (!match?.sameWork || row.type !== 'bf:Instance') return;
    return printingFacts(match.fields, match.membership, locale);
  }
  const membership = row.statement.id;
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

  const fields = citationFields({
    subject: body.subject,
    related: body.related,
    definitions: catalogue.definitions,
    directions: catalogue.directions,
    digest,
    reader,
    locale,
  });
  if (
    !fields
      .statements('schema:exampleOfWork', 'wikibase-item')
      .some(({ id, value }) => id === membership && value.type === 'value' && value.content === work)
  )
    return;
  return printingFacts(fields, membership, locale);
}

function printingFacts({ creditNames, values }: ReturnType<typeof citationFields>, membership: string, locale: Locale) {
  return {
    membership,
    translators: creditNames(editionTranslatorProperty, locale),
    isbns: values('schema:isbn', 'external-id').flatMap((value) =>
      typeof value === 'string' && value.trim() ? [value.trim()] : [],
    ),
  };
}

export function EditionIdentity({
  id,
  scope,
  locale,
  children,
}: {
  id: string;
  scope: EditionIdentityScope;
  locale: Locale;
  children?: ((membership: string) => ReactNode) | undefined;
}) {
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
    <>
      <div className="flex min-w-0 basis-full flex-wrap items-center gap-x-2 text-sm wrap-anywhere">
        <div ref={status} tabIndex={-1} id={id} role="status" className="min-w-0">
          {read.isPending || read.isFetching ? (
            <span className="text-muted-foreground">{m.route_loading_detail({}, o)}</span>
          ) : facts ? (
            <dl className="flex flex-wrap gap-x-5 gap-y-1">
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <dt className="text-muted-foreground">{m.literary_edition_compare_translator({}, o)}</dt>
                <dd>
                  <bdi>
                    {facts.translators.length ? new Intl.ListFormat(locale).format(facts.translators) : missing}
                  </bdi>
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
      {facts && children?.(facts.membership)}
    </>
  );
}
