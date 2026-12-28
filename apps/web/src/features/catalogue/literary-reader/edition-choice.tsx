import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import type { SubjectPageData } from '../../pages/page-model';
import { chapterMembership } from '../../../books/reader/catalogue-chapters';
import { EditionChapters, type EditionVisit } from './edition-chapters';
import { EditionRatings } from './edition-ratings';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useRouter } from '@tanstack/react-router';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../../../shell/history-return-focus';
import { citeComparedEditions } from '../cite/edition-visit';
import { publicCitationReading } from '../cite/source';
import { browserSessionOwner } from '../../../session/browser-state';
import { useQueries } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { MetaLine } from '@rezics/ui/meta-line';
import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { type MouseEvent, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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
import { EditionTranslatorCredit, editionTranslatorScope } from '../credit-inspection/edition-translator';
import { editionTranslatorProperty } from './presentation';
import { literaryGrain, literarySelected, type LiteraryRow } from './model';
import { literaryDestination } from './navigation';
import { type Locale } from '../../../paraglide/runtime.js';
import { editionDescriptionLabel } from '../../pages/work-description';
import { comparisonLimit, type EditionPick } from './edition-filter-visit';
import { EditionIsbn } from './edition-isbn';
import { EditionReading } from './edition-reading';
import { literaryStyle } from './style';

const workProperty = 'schema:exampleOfWork';
const formatProperty = 'wdt:P437';
const readingFields = ['schema:inLanguage', editionTranslatorProperty, 'schema:isbn'] as const;
const fields = [
  ...readingFields,
  formatProperty,
  'schema:publisher',
  'schema:datePublished',
  'schema:numberOfPages',
] as const;

type EditionChoiceProps = {
  searchEditions: boolean;
  picks: EditionPick[];
  setPicks(picks: EditionPick[]): void;
  remember(event?: MouseEvent, returnTo?: string): void;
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

type EditionScope = Omit<
  EditionChoiceProps,
  'rows' | 'notes' | 'returnToFor' | 'node' | 'picks' | 'setPicks' | 'remember' | 'searchEditions'
>;
type Candidate = EditionPick & { source: LiteraryRow | undefined };

function editionTitle(row: LiteraryRow, locale: string) {
  return row.label.text || m.subject_value_unlabelled({}, { locale: locale as never });
}

function editionColumn(
  row: Candidate,
  scope: EditionScope,
  page: SubjectPageData | undefined,
  loading: boolean,
  retry: () => void,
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
    !!page &&
    !page.account &&
    subjectPageRealm(page) === realm &&
    body?.subject.id === row.id &&
    !body.account &&
    body.subject.type === row.type &&
    body.subject.context === (context?.id ?? PAGE_GLOBAL_CONTEXT) &&
    (page.context?.id ?? null) === (context?.id ?? null) &&
    (page.context?.population.kind !== 'realm' || page.context.population.id === realm) &&
    page.requestedReader === viewer &&
    catalogue?.state === 'released' &&
    catalogue.digest === digest &&
    catalogue.type === row.type &&
    literaryGrain(body.subject.type, catalogue.definitions) === 'edition' &&
    admitsRelation(workProperty) &&
    literarySelected(body.subject, workProperty, reader).some(
      ({ id, property, value }) =>
        id === row.membership &&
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

  const label = current ? pageText(body.subject.labels, locale) : row.source?.label;
  const title = label?.text || m.subject_value_unlabelled({}, o);
  const summary = current && body.summary?.id === row.id && body.summary.type === row.type ? body.summary : undefined;
  const description = editionDescriptionLabel(summary?.description, title);
  const href = literaryDestination(row.id, title, locale, row.returnTo, realm, context);
  const heading = (
    <div className="min-w-0">
      <h3 lang={label?.lang} className="break-words font-medium">
        {current ? (
          <ExactEditionLink href={href} className={literaryStyle.link}>
            {title}
          </ExactEditionLink>
        ) : (
          title
        )}
      </h3>
      {(description || ordinal) && (
        <p className="text-sm text-muted-foreground">
          {ordinal && '#' + ordinal + ' '}
          {description}
        </p>
      )}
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
          label: title,
          context: body.subject.context,
          realm,
          locale,
          spoiler: reader.spoilerLevel,
        }
      : undefined;
  // Both views use the same admitted statements, including the translator's own credit and sources.
  function facts(view: 'details' | 'reading') {
    if (!current) return null;
    const reading = view === 'reading';
    return (
      <dl className={reading ? 'min-w-0 space-y-1' : 'row-start-2 -row-end-1 grid min-w-0 grid-rows-subgrid'}>
        {(reading ? readingFields : fields).map((property, index) => {
          const definitions = catalogue.definitions;
          const descriptor = definitions?.properties[property];
          const label =
            reading && property === 'schema:inLanguage'
              ? { text: m.literary_edition_reading_language({}, o), lang: undefined }
              : fieldLabel(pageText(descriptor?.labels, locale), locale);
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
            <div
              key={property}
              data-property={property}
              style={reading ? undefined : { gridRow: index + 1 }}
              className={reading ? 'flex min-w-0 flex-wrap items-baseline gap-x-2' : 'min-w-0 border-t pt-2'}
            >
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
    );
  }
  const rateable = !!summary && row.type === 'bf:Instance';
  const reviewsHref =
    rateable && page && subjectTabs(page).some((tab) => tab.view === 'reviews')
      ? subjectViewHref({ id: row.id, label: title }, locale, 'reviews')
      : undefined;
  const citable = current && row.type === 'bf:Instance' && publicCitationReading(page, body);
  return {
    id: row.id,
    heading,
    title,
    description,
    status,
    book,
    facts: current ? facts : undefined,
    rateable,
    reviewsHref,
    citable,
  };
}

function useColumns(
  rows: Candidate[],
  scope: EditionScope,
  instance: string,
  ordinal: (row: Candidate) => number | undefined,
) {
  const { locale, realm, viewer } = scope;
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
  return rows.map((row, i) => {
    const read = reads[i]!;
    const page = !read.isFetching && !read.isError && read.data?.kind === 'page' ? read.data.page : undefined;
    return editionColumn(row, scope, page, read.isFetching, () => void read.refetch(), ordinal(row));
  });
}

// Recheck pins that the current page cannot describe. Do not trust a previous page's labels.
function EarlierChoices({
  rows,
  scope,
  remove,
  ordinal,
}: {
  rows: Candidate[];
  scope: EditionScope;
  remove(id: string): void;
  ordinal: (row: Candidate) => number | undefined;
}) {
  const instance = useId();
  const columns = useColumns(rows, scope, instance, ordinal);
  const o = { locale: scope.locale as Locale };
  return (
    <div className="space-y-1">
      <p className="text-sm font-medium">{m.literary_edition_retained({}, o)}</p>
      {columns.map(({ id, title, description, status }, i) => (
        <div key={id} className="flex items-center gap-2 rounded-md bg-muted px-2 py-1 text-sm">
          <div className="min-w-0 flex-1 wrap-anywhere">
            <div id={instance + id}>
              #{ordinal(rows[i]!)} {title}
              {description && <div className="text-muted-foreground">{description}</div>}
            </div>
            {status}
          </div>
          <Button
            aria-describedby={instance + id}
            type="button"
            variant="ghost"
            className="ui-control"
            onClick={() => remove(id)}
          >
            {m.literary_edition_remove({}, o)}
          </Button>
        </div>
      ))}
    </div>
  );
}

function ComparisonReading({ edition, locale, row }: { edition: Candidate; locale: Locale; row: string }) {
  const [attempt, retry] = useState(0);
  return (
    <EditionReading
      key={attempt}
      edition={edition.id}
      locale={locale}
      row={row}
      returnTo={edition.returnTo}
      retry={() => retry(attempt + 1)}
    />
  );
}

function EditionComparison({
  startReading,
  rows,
  cite,
  notes,
  scope,
  instance,
  owner,
  visit,
  ordinal,
  remember,
}: {
  rows: Candidate[];
  startReading: boolean;
  cite: (() => void) | undefined;
  notes: EditionChoiceProps['notes'];
  scope: EditionScope;
  instance: string;
  owner: string;
  visit: EditionVisit | undefined;
  ordinal: (row: Candidate) => number | undefined;
  remember: EditionChoiceProps['remember'];
}) {
  const { locale, viewer, realm } = scope;
  const o = { locale: locale as never };
  const [view, setView] = useState(visit ? 'chapters' : startReading ? 'reading' : 'details');
  const visited = useVisitedTabs(view);
  const tabStyle = 'min-h-9 flex-auto whitespace-normal';
  const [reading, setReading] = useState<string>();
  const columns = useColumns(rows, scope, instance, ordinal);
  const cues = (row: Candidate) => (row.source ? notes(row.source) : []);
  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        if (value === 'details' || value === 'chapters' || value === 'reading') {
          setReading(undefined);
          setView(value);
        }
      }}
      className="min-w-0 gap-3"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <TabsList
          className="max-w-full group-data-horizontal/tabs:h-auto"
          aria-label={m.literary_reader_editions({}, o)}
        >
          <TabsTrigger className={tabStyle} value="details">
            {m.subject_details({}, o)}
          </TabsTrigger>
          <TabsTrigger className={tabStyle} value="reading">
            {m.literary_edition_reading({}, o)}
          </TabsTrigger>
          <TabsTrigger className={tabStyle} value="chapters">
            {m.book_contents_chapters({}, o)}
          </TabsTrigger>
        </TabsList>
        {view === 'details' && cite && columns.every((column) => column.citable) && (
          <Button type="button" variant="outline" className="ui-control max-w-full whitespace-normal" onClick={cite}>
            {m.cite_editions_open({}, o)}
          </Button>
        )}
      </div>
      <TabsContent value="details" className="min-w-0">
        {view === 'details' && columns.length === 2 && columns.every((column) => column.rateable) && (
          <EditionRatings
            key={JSON.stringify([owner, columns.map(({ id }) => id)])}
            pageReader={viewer}
            realm={realm}
            locale={locale}
            editions={rows.map((row, index) => {
              const other = cues(rows[1 - index]!);
              const differences = cues(row).filter((note) => !other.includes(note));
              const order = ordinal(row);
              const title = columns[index]!.title + (order ? ' #' + order : '');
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
          {columns.map(({ id, heading, status, facts }, index) => (
            <article key={id} className="row-span-full grid min-w-0 snap-start grid-rows-subgrid wrap-anywhere">
              <div className="min-w-0 space-y-2" onClickCapture={(event) => remember(event, rows[index]!.returnTo)}>
                <div id={instance + id}>{heading}</div>
                {facts && (
                  <Button
                    variant="secondary"
                    type="button"
                    aria-expanded={reading === id}
                    aria-describedby={instance + id}
                    className="ui-control max-w-full whitespace-normal"
                    onClick={() => setReading(reading === id ? undefined : id)}
                  >
                    {m.literary_edition_reading({}, o)}
                  </Button>
                )}
                {facts && reading === id && view === 'details' && (
                  <ComparisonReading edition={rows[index]!} locale={locale as Locale} row={instance + id} />
                )}
              </div>
              {status ?? facts?.('details')}
            </article>
          ))}
        </div>
      </TabsContent>
      <TabsContent value="reading" className="min-w-0">
        {view === 'reading' && (
          <div className="divide-y border-y">
            {columns.map(({ id, heading, status, facts }, index) => {
              const label = instance + '-read-' + id;
              const edition = rows[index]!;
              return (
                <article
                  key={id}
                  aria-labelledby={label}
                  className="grid min-w-0 items-start gap-x-5 gap-y-2 py-4 wrap-anywhere md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.1fr)]"
                >
                  <div id={label} onClickCapture={(event) => remember(event, edition.returnTo)}>
                    {heading}
                  </div>
                  {!facts ? (
                    <div className="md:col-span-2">{status}</div>
                  ) : (
                    <>
                      {facts('reading')}
                      <div className="min-w-0" onClickCapture={(event) => remember(event, edition.returnTo)}>
                        <ComparisonReading edition={edition} locale={locale as Locale} row={label} />
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </TabsContent>
      <TabsContent
        value="chapters"
        onClickCapture={(event) => remember(event)}
        keepMounted={visited.includes('chapters')}
        className="min-w-0"
      >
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

/** Keep exact selections when filters hide a row or the reader turns the page. */
export function EditionChoice({
  searchEditions,
  rows,
  notes,
  returnToFor,
  node,
  picks,
  setPicks,
  remember,
  ...scope
}: EditionChoiceProps) {
  const { locale, context, realm, work } = scope;
  const o = { locale: locale as never };
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [startReading, setStartReading] = useState(false);
  const [compared, setCompared] = useState<readonly string[]>([]);
  const router = useRouter({ warn: false });
  const [visit, setVisit] = useState<EditionVisit>();
  const disclosure = useRef<HTMLDetailsElement>(null);
  const picker = useRef<HTMLFieldSetElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const compare = useRef<HTMLButtonElement>(null);
  const focus = useRef<'picker' | 'results' | 'compare' | null>(null);
  useLayoutEffect(() => {
    const target =
      focus.current === 'compare'
        ? compare.current
        : focus.current === 'results'
          ? results.current
          : focus.current === 'picker'
            ? picker.current
            : null;
    focus.current = null;
    target?.focus();
  }, [compared]);
  const unique = new Map<string, LiteraryRow>();
  for (const row of rows) {
    if (row.id !== work && !unique.has(row.id)) unique.set(row.id, row);
  }
  const candidates = [...unique.values()];
  const pick = (row: LiteraryRow): EditionPick => ({
    id: row.id,
    type: row.type,
    membership: row.statement.id,
    returnTo: returnToFor(node + ':' + row.statement.id),
  });
  const chosen = picks.map((item) => {
    const row = unique.get(item.id);
    return { ...item, source: row?.statement.id === item.membership && row.type === item.type ? row : undefined };
  });
  const earlier = chosen.filter((item) => !item.source);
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
      const previous = JSON.parse(key) as EditionVisit | { cite: true; editions: string[] };
      element.open = true;
      setPicks(
        previous.editions.flatMap((id) => {
          const pinned = picks.find((item) => item.id === id);
          const row = unique.get(id);
          return pinned ? [pinned] : row ? [pick(row)] : [];
        }),
      );
      setCompared(previous.editions);
      if ('cite' in previous) focus.current = 'results';
      else setVisit(previous);
      return undefined;
    });
  }, [router, owner]);
  if (!searchEditions && !chosen.length && !candidates.length) return null;

  const titles = new Map<string, number>();
  for (const row of candidates) {
    const title = editionTitle(row, locale);
    titles.set(title, (titles.get(title) ?? 0) + 1);
  }
  const ordinal = (row: LiteraryRow) =>
    (titles.get(editionTitle(row, locale)) ?? 0) > 1 ? candidates.indexOf(row) + 1 : undefined;
  const comparing =
    compared.length >= 2 &&
    compared.length === chosen.length &&
    chosen.every((row, index) => row.id === compared[index]);
  function openComparison(reading: boolean) {
    focus.current = comparing ? 'picker' : 'results';
    setVisit(undefined);
    setStartReading(reading);
    setCompared(comparing ? [] : chosen.map(({ id }) => id));
  }
  const order = (row: Candidate) =>
    earlier.length || (row.source && ordinal(row.source))
      ? chosen.findIndex((item) => item.id === row.id) + 1
      : undefined;
  return (
    <details
      ref={disclosure}
      data-slot="literary-edition-comparison"
      className="group/compare min-w-0 space-y-3 border-y border-border pb-2"
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
        if (!event.currentTarget.open) {
          setVisit(undefined);
          setCompared([]);
        }
      }}
    >
      <NativeDisclosureSummary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-sm font-semibold wrap-anywhere">
        {m.literary_reader_editions({}, o)}
        {chosen.length > 0 && (
          <span className="ms-auto text-sm font-normal tabular-nums text-muted-foreground group-open/compare:hidden">
            {m.library_collection_selection_count({ count: chosen.length }, o)}
          </span>
        )}
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open/compare:rotate-180" />
      </NativeDisclosureSummary>
      <fieldset
        ref={picker}
        hidden={comparing}
        tabIndex={-1}
        className="min-w-0 scroll-mt-32 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
      >
        <legend className={literaryStyle.muted}>{m.literary_edition_compare_select({}, o)}</legend>
        {expanded && !comparing && searchEditions && picks.length < comparisonLimit && (
          <EditionIsbn
            key={JSON.stringify([owner, picks])}
            scope={scope}
            picks={picks}
            keep={(edition) => {
              if (picks.some((item) => item.id === edition.id) || picks.length >= comparisonLimit) return;
              const row = unique.get(edition.id);
              // Only a row in this window can supply a return focus. ISBN discovery supplies no cursor.
              const choice =
                row?.statement.id === edition.membership && row.type === edition.type
                  ? pick(row)
                  : { ...edition, returnTo: returnToFor('') };
              setPicks([...picks, choice]);
              focus.current = picks.length ? 'compare' : 'picker';
              setCompared([]);
            }}
          />
        )}
        {expanded && !comparing && earlier.length > 0 && (
          <EarlierChoices
            rows={earlier}
            scope={scope}
            ordinal={order}
            remove={(id) => {
              setPicks(picks.filter((item) => item.id !== id));
              picker.current?.focus();
            }}
          />
        )}
        <div className="grid gap-x-5 gap-y-2 sm:grid-cols-2">
          {candidates.map((row, index) => {
            const position = picks.findIndex((item) => item.id === row.id);
            const checked = position >= 0;
            const short = editionDescriptionLabel(row.description, row.label.text);
            const attributes = [...notes(row)];
            if (ordinal(row)) attributes.unshift(short || m.literary_edition_chapters_entry({ number: index + 1 }, o));
            // The number always names a comparison column, even for choices from another page.
            const number = checked && (earlier.length || ordinal(row)) ? position + 1 : undefined;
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
                    setPicks(include ? [...picks, pick(row)] : picks.filter((item) => item.id !== row.id));
                    setCompared([]);
                  }}
                />
                <span className="min-w-0 break-words">
                  <span id={labelId}>
                    <span lang={row.label.lang}>{editionTitle(row, locale)}</span>
                    {number && <small className="ms-1 text-muted-foreground">#{number}</small>}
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
          ref={compare}
          className="ui-control scroll-my-32"
          type="button"
          variant={comparing ? 'outline' : 'default'}
          aria-controls={comparing ? id : undefined}
          disabled={chosen.length < 2}
          onClick={() => openComparison(false)}
        >
          {comparing ? m.literary_edition_compare_change({}, o) : m.literary_reader_editions({}, o)}
        </Button>
        {!comparing && chosen.length >= 2 && (
          <Button
            type="button"
            variant="outline"
            className="ui-control max-w-full whitespace-normal"
            onClick={() => openComparison(true)}
          >
            {m.literary_edition_check_selected({}, o)}
          </Button>
        )}
        <span role="status" className="text-sm text-muted-foreground tabular-nums">
          {m.library_collection_selection_count({ count: chosen.length }, o)}
        </span>
        {!comparing && chosen.length > 0 && (
          <Button
            variant="ghost"
            className="ui-control"
            type="button"
            onClick={() => {
              setPicks([]);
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
            startReading={startReading}
            rows={chosen}
            cite={
              router && searchEditions && scope.viewer === null
                ? () => {
                    const editions = chosen.map(({ id }) => id);
                    rememberHistoryReturnTarget(
                      router,
                      'book-directory',
                      JSON.stringify({ cite: true, editions }),
                      owner,
                    );
                    remember();
                    citeComparedEditions(router, locale as Locale, editions);
                  }
                : undefined
            }
            notes={notes}
            scope={scope}
            instance={id}
            owner={owner}
            visit={visit}
            ordinal={order}
            remember={remember}
          />
        </div>
      )}
    </details>
  );
}
