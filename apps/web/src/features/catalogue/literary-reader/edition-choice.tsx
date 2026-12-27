import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import type { SubjectPageData } from '../../pages/page-model';
import { chapterMembership } from '../../../books/reader/catalogue-chapters';
import { EditionChapters, type EditionVisit } from './edition-chapters';
import { EditionRatings } from './edition-ratings';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useRouter } from '@tanstack/react-router';
import { restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { browserSessionOwner } from '../../../session/browser-state';
import { useQueries } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { MetaLine } from '@rezics/ui/meta-line';
import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Reader } from '../../../subject/reader';
import { ExactEditionLink } from '../../pages/cover-list';
import { workQuantity } from '../../pages/work-quantity';
import { ReadingDate } from '../../pages/reading-date';
import { RecordedBookLength } from '../../pages/recorded-book-length';
import { CandidateValue } from '../../pages/scalar-value';
import { fieldLabel, pageText } from '../../pages/shared';
import { subjectViewHref } from '../../../subject/subject-href';
import { subjectTabs } from '../../pages/views';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import {
  EditionTranslatorCredit,
  editionTranslatorProperty,
  editionTranslatorScope,
} from '../credit-inspection/edition-translator';
import { literaryGrain, literarySelected, type LiteraryRow } from './model';
import { literaryDestination } from './navigation';
import { literaryStyle } from './style';

const comparisonLimit = 3;
const workProperty = 'schema:exampleOfWork';
const formatProperty = 'wdt:P437';
const fields = [
  'schema:inLanguage',
  formatProperty,
  'schema:publisher',
  'schema:datePublished',
  'schema:numberOfPages',
  'schema:isbn',
  editionTranslatorProperty,
] as const;

type EditionChoiceProps = {
  work: string;
  rows: readonly LiteraryRow[];
  notes: (row: LiteraryRow) => string[];
  locale: string;
  context: SelectedContext | null | undefined;
  realm: string | undefined;
  viewer: string | null;
  digest: string;
  reader: Reader;
  returnToFor: (focus: string) => string;
  node: string;
};

type EditionScope = Omit<EditionChoiceProps, 'rows' | 'notes' | 'returnToFor' | 'node'>;

function editionTitle(row: LiteraryRow, locale: string) {
  return row.label.text || m.subject_value_unlabelled({}, { locale: locale as never });
}

function editionColumn(
  row: LiteraryRow,
  scope: EditionScope,
  page: SubjectPageData | undefined,
  loading: boolean,
  retry: () => void,
  href: string,
  ordinal: number | undefined,
) {
  const { work, context, realm, viewer, locale, reader, digest } = scope;
  const o = { locale: locale as never };
  const catalogue = page?.catalogue;
  const admitsRelation = (property: string) =>
    catalogue?.directions?.some(
      (direction) =>
        direction.property === property &&
        direction.direction === 'forward' &&
        direction.state === 'admitted' &&
        direction.release === digest,
    ) ?? false;
  const body = page && subjectBody(page);
  const current =
    body?.subject.id === row.id &&
    body.subject.type === row.type &&
    body.subject.context === (context?.id ?? PAGE_GLOBAL_CONTEXT) &&
    (page?.context?.id ?? null) === (context?.id ?? null) &&
    page?.requestedReader === viewer &&
    catalogue?.state === 'released' &&
    catalogue.digest === digest &&
    literaryGrain(body.subject.type, catalogue.definitions) === 'edition' &&
    admitsRelation(workProperty) &&
    literarySelected(body.subject, workProperty, reader).some(
      ({ id, property, value }) =>
        id === row.statement.id &&
        property.id === workProperty &&
        property.data_type === 'wikibase-item' &&
        value.type === 'value' &&
        value.content === work,
    );
  const translator = current ? editionTranslatorScope(body.subject, catalogue, realm, context ?? undefined) : undefined;
  const fallbackLabels = {
    'schema:inLanguage': m.catalogue_file_language({}, o),
    [formatProperty]: m.literary_edition_compare_format({}, o),
    'schema:publisher': m.release_search_publisher({}, o),
    'schema:datePublished': m.book_overview_published({}, o),
    'schema:numberOfPages': undefined,
    'schema:isbn': 'ISBN',
    [editionTranslatorProperty]: m.literary_edition_compare_translator({}, o),
  };

  const heading = (
    <div className="min-w-0">
      <h3 lang={row.label.lang} className="break-words font-medium">
        {current ? (
          <ExactEditionLink href={href} className={literaryStyle.link}>
            {editionTitle(row, locale)}
          </ExactEditionLink>
        ) : (
          editionTitle(row, locale)
        )}
      </h3>
      {ordinal && <p className="text-xs text-muted-foreground">#{ordinal}</p>}
      {current && <RecordedBookLength subject={body.subject} reader={reader} locale={locale} />}
    </div>
  );
  const status = loading ? (
    <p role="status" className={literaryStyle.muted}>
      {m.subject_relation_loading({}, o)}
    </p>
  ) : current ? null : (
    <div className="space-y-2">
      <p role="status" className={literaryStyle.muted}>
        {m.literary_edition_compare_unavailable({}, o)}
      </p>
      <Button className="ui-control-sm" variant="outline" size="sm" type="button" onClick={retry}>
        {m.subject_section_retry({}, o)}
      </Button>
    </div>
  );
  const book =
    current && admitsRelation(chapterMembership)
      ? {
          id: row.id,
          label: row.label.text,
          context: body.subject.context,
          realm,
          locale,
          spoiler: reader.spoilerLevel,
        }
      : undefined;
  const details = current ? (
    <dl className="row-start-2 -row-end-1 grid min-w-0 grid-rows-subgrid">
      {fields.map((property, index) => {
        const definitions = catalogue.definitions;
        const descriptor = definitions?.properties[property];
        const label = fieldLabel(pageText(descriptor?.labels, locale), locale);
        const admitted =
          property === editionTranslatorProperty
            ? translator?.state === 'admitted'
            : descriptor &&
              definitions?.types[body.subject.type]?.properties.includes(property) &&
              (!descriptor.relation || admitsRelation(property));
        if (!label.text && !fallbackLabels[property]) return null;
        const statements = admitted
          ? literarySelected(body.subject, property, reader).filter(
              (statement) =>
                statement.property.id === property &&
                (statement.property.data_type !== 'wikibase-item' ||
                  statement.value.type !== 'value' ||
                  (typeof statement.value.content === 'string' &&
                    Object.hasOwn(body.related, statement.value.content))),
            )
          : [];
        return (
          <div key={property} data-property={property} style={{ gridRow: index + 1 }} className="min-w-0 border-t pt-2">
            <dt className="text-xs text-muted-foreground" lang={label.lang}>
              {label.text || fallbackLabels[property]}
            </dt>
            <dd className="min-w-0 space-y-1 text-sm font-medium">
              {statements.length
                ? statements.map((statement) => (
                    <div key={statement.id}>
                      {property === editionTranslatorProperty && translator ? (
                        <EditionTranslatorCredit
                          edition={body.subject}
                          statement={statement}
                          related={body.related}
                          scope={translator}
                          locale={locale}
                          link={ExactEditionLink}
                        />
                      ) : property === 'schema:datePublished' &&
                        statement.property.data_type === 'time' &&
                        statement.value.type === 'value' ? (
                        <ReadingDate value={statement.value.content} locale={locale} />
                      ) : (
                        (workQuantity(statement, locale) ?? (
                          <CandidateValue
                            snak={statement}
                            locale={locale}
                            related={body.related}
                            link={ExactEditionLink}
                          />
                        ))
                      )}
                    </div>
                  ))
                : m.subject_value_unknown({}, o)}
            </dd>
          </div>
        );
      })}
    </dl>
  ) : null;
  const rateable =
    current &&
    !!page &&
    !page.account &&
    !body.account &&
    row.type === 'bf:Instance' &&
    catalogue.type === row.type &&
    body.summary?.id === row.id &&
    body.summary.type === row.type &&
    subjectPageRealm(page) === realm &&
    (page.context?.population.kind !== 'realm' || page.context.population.id === realm);
  const reviewsHref =
    rateable && subjectTabs(page).some((tab) => tab.view === 'reviews')
      ? subjectViewHref({ id: row.id, label: row.label.text }, locale, 'reviews')
      : undefined;
  return { id: row.id, heading, status, book, details, rateable, reviewsHref };
}

function EditionComparison({
  rows,
  notes,
  scope,
  instance,
  owner,
  visit,
  ordinal,
  href,
}: {
  rows: LiteraryRow[];
  notes: EditionChoiceProps['notes'];
  scope: EditionScope;
  instance: string;
  owner: string;
  visit: EditionVisit | undefined;
  ordinal: (row: LiteraryRow) => number | undefined;
  href: (row: LiteraryRow) => string;
}) {
  const { locale, viewer, realm } = scope;
  const o = { locale: locale as never };
  const [view, setView] = useState(visit ? 'chapters' : 'details');
  const visited = useVisitedTabs(view);
  // Both views require the same fresh work membership for each edition.
  const reads = useQueries({
    queries: rows.map((row) => {
      const request = subjectPageQuery(row.id, locale, 'overview', realm, viewer);
      return {
        ...request,
        queryKey: ['literary-edition-comparison', instance, ...request.queryKey],
        gcTime: 0,
        refetchOnMount: 'always' as const,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        throwOnError: false,
      };
    }),
  });
  const columns = rows.map((row, i) => {
    const read = reads[i]!;
    const page = !read.isFetching && !read.isError && read.data?.kind === 'page' ? read.data.page : undefined;
    return editionColumn(row, scope, page, read.isFetching, () => void read.refetch(), href(row), ordinal(row));
  });
  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        if (value === 'details' || value === 'chapters') setView(value);
      }}
      className="min-w-0 gap-3"
    >
      <TabsList aria-label={m.literary_reader_editions({}, o)}>
        <TabsTrigger value="details">{m.subject_details({}, o)}</TabsTrigger>
        <TabsTrigger value="chapters">{m.book_contents_chapters({}, o)}</TabsTrigger>
      </TabsList>
      <TabsContent value="details" className="min-w-0">
        {view === 'details' && columns.length === 2 && columns.every((column) => column.rateable) && (
          <EditionRatings
            key={JSON.stringify([owner, columns.map(({ id }) => id)])}
            pageReader={viewer}
            realm={realm}
            locale={locale}
            editions={rows.map((row, index) => {
              const other = notes(rows[1 - index]!);
              const differences = notes(row).filter((note) => !other.includes(note));
              const order = ordinal(row);
              const title = editionTitle(row, locale) + (order ? ' #' + order : '');
              return {
                id: row.id,
                title,
                label: differences.join(' · ') || title,
                reviewsHref: columns[index]!.reviewsHref,
              };
            })}
          />
        )}
        <div
          tabIndex={rows.length === 3 ? 0 : -1}
          className="grid min-w-0 snap-x auto-cols-[minmax(min(12rem,46%),1fr)] grid-flow-col gap-x-4 gap-y-3 overflow-x-auto p-1 pb-4"
          style={{ gridTemplateRows: `repeat(${fields.length + 1}, auto)` }}
        >
          {columns.map(({ id, heading, status, details }) => (
            <article key={id} className="row-span-full grid min-w-0 snap-start grid-rows-subgrid wrap-anywhere">
              {heading}
              {status ?? details}
            </article>
          ))}
        </div>
      </TabsContent>
      <TabsContent value="chapters" keepMounted={visited.includes('chapters')} className="min-w-0">
        <EditionChapters
          columns={columns}
          owner={owner}
          visit={visit}
          viewer={viewer}
          instance={instance}
          locale={locale}
        />
      </TabsContent>
    </Tabs>
  );
}

/** The picker only offers distinct, already disclosed editions from the selected Work window. */
export function EditionChoice({ rows, notes, returnToFor, node, ...scope }: EditionChoiceProps) {
  const { locale, context, realm, work } = scope;
  const o = { locale: locale as never };
  const id = useId();
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [compared, setCompared] = useState<readonly string[]>([]);
  const router = useRouter({ warn: false });
  const [visit, setVisit] = useState<EditionVisit>();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const picker = useRef<HTMLFieldSetElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const focus = useRef<'picker' | 'results' | null>(null);
  useLayoutEffect(() => {
    const target = focus.current === 'results' ? results.current : focus.current === 'picker' ? picker.current : null;
    focus.current = null;
    target?.focus();
  }, [compared]);
  const unique = new Map<string, LiteraryRow>();
  for (const row of rows) {
    if (row.id !== work && !unique.has(row.id)) unique.set(row.id, row);
  }
  const candidates = [...unique.values()];
  const owner = JSON.stringify([
    'edition-chapters',
    work,
    node,
    context?.id,
    realm,
    locale,
    scope.viewer,
    scope.digest,
    scope.reader.spoilerLevel,
    scope.reader.suitability,
    browserSessionOwner.getSnapshot().revision,
    candidates.map((row) => [row.id, row.statement.id]),
  ]);
  useEffect(() => {
    const element = disclosure.current;
    if (!element || !router) return;
    restoreHistoryReturnFocus(router, 'book-directory', element, owner, (key) => {
      // The in-memory opener belongs to this history entry and exactly these memberships.
      const previous = JSON.parse(key) as EditionVisit;
      element.open = true;
      setSelected(previous.editions);
      setCompared(previous.editions);
      setVisit(previous);
      return undefined;
    });
  }, [router, owner]);
  if (candidates.length < 2) return null;

  const titles = new Map<string, number>();
  for (const row of candidates) {
    const title = editionTitle(row, locale);
    titles.set(title, (titles.get(title) ?? 0) + 1);
  }
  const ordinal = (row: LiteraryRow) =>
    (titles.get(editionTitle(row, locale)) ?? 0) > 1 ? candidates.indexOf(row) + 1 : undefined;
  const chosen = candidates.filter((row) => selected.includes(row.id));
  const comparedRows = candidates.filter((row) => compared.includes(row.id));
  const comparing = comparedRows.length >= 2;
  return (
    <details
      ref={disclosure}
      data-slot="literary-edition-comparison"
      className="group/compare min-w-0 space-y-3 border-y border-border pb-2"
      onToggle={(event) => {
        if (!event.currentTarget.open) {
          setVisit(undefined);
          setCompared([]);
        }
      }}
    >
      <NativeDisclosureSummary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold wrap-anywhere">
        {m.literary_reader_editions({}, o)}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/compare:rotate-180" />
      </NativeDisclosureSummary>
      <fieldset
        ref={picker}
        hidden={comparing}
        tabIndex={-1}
        className="min-w-0 scroll-mt-32 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <legend className={literaryStyle.muted}>{m.literary_edition_compare_select({}, o)}</legend>
        <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
          {candidates.map((row, index) => {
            const checked = selected.includes(row.id);
            const attributes = notes(row);
            const labelId = `${id}-label-${index}`;
            const attributesId = `${id}-attributes-${index}`;
            return (
              <label
                key={row.id}
                className="flex min-h-11 min-w-0 cursor-pointer items-start gap-2 rounded-md px-2 py-2 text-sm hover:bg-muted/60 has-aria-checked:bg-muted has-disabled:cursor-default has-disabled:text-muted-foreground"
              >
                <Checkbox
                  className="mt-1"
                  checked={checked}
                  aria-labelledby={labelId}
                  aria-describedby={attributes.length ? attributesId : undefined}
                  disabled={!checked && chosen.length >= comparisonLimit}
                  onCheckedChange={(include) => {
                    setSelected((current) =>
                      include ? [...current, row.id] : current.filter((value) => value !== row.id),
                    );
                    setCompared([]);
                  }}
                />
                <span className="min-w-0 break-words">
                  <span id={labelId}>
                    <span lang={row.label.lang}>{editionTitle(row, locale)}</span>
                    {ordinal(row) && <small className="ms-1 text-muted-foreground">#{ordinal(row)}</small>}
                  </span>
                  {attributes.length > 0 && (
                    <span id={attributesId} className="block text-xs text-muted-foreground">
                      <MetaLine items={attributes} />
                    </span>
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 py-2">
        <Button
          className="ui-control"
          type="button"
          variant={comparing ? 'outline' : 'default'}
          aria-controls={comparing ? id : undefined}
          disabled={chosen.length < 2}
          onClick={() => {
            focus.current = comparing ? 'picker' : 'results';
            setVisit(undefined);
            setCompared(comparing ? [] : chosen.map(({ id }) => id));
          }}
        >
          {comparing ? m.literary_edition_compare_change({}, o) : m.literary_reader_editions({}, o)}
        </Button>
        <span role="status" className="text-sm text-muted-foreground tabular-nums">
          {m.library_collection_selection_count({ count: chosen.length }, o)}
        </span>
        {!comparing && chosen.length > 0 && (
          <Button
            variant="ghost"
            className="ui-control"
            type="button"
            onClick={() => {
              setSelected([]);
              picker.current?.focus();
            }}
          >
            {m.collection_workbench_clear_selection({}, o)}
          </Button>
        )}
      </div>
      {comparing && (
        <div
          id={id}
          ref={results}
          tabIndex={-1}
          aria-label={m.literary_reader_editions({}, o)}
          className="min-w-0 scroll-mt-48 focus-visible:outline-2 focus-visible:outline-ring"
          role="region"
        >
          <EditionComparison
            rows={comparedRows}
            notes={notes}
            scope={scope}
            instance={id}
            owner={owner}
            visit={visit}
            ordinal={ordinal}
            href={(row) =>
              literaryDestination(
                row.id,
                row.label.text,
                locale,
                returnToFor(`${node}:${row.statement.id}`),
                realm,
                context,
              )
            }
          />
        </div>
      )}
    </details>
  );
}
