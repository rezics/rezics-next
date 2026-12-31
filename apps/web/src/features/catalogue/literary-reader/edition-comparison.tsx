import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import type { SubjectPageData } from '../../pages/page-model';
import { chapterMembership } from '../../../books/reader/catalogue-chapters';
import { EditionChapters, type EditionVisit } from './edition-chapters';
import { EditionRatings } from './edition-ratings';
import { Cover } from '@rezics/ui/cover';
import { coverSrc } from '../../../media/cover-src';
import { publicCitationReading } from '../cite/source';
import { useQueries } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { PAGE_GLOBAL_CONTEXT, type SelectedContext } from '@rezics/composition';
import { type MouseEvent, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronDown } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Reader } from '../../../subject/reader';
import { workQuantity } from '../../pages/work-quantity';
import { ReadingDate } from '../../pages/reading-date';
import { RecordedBookLength } from '../../pages/recorded-book-length';
import { CandidateValue } from '../../pages/scalar-value';
import { fieldLabel, pageText, PlainLink } from '../../pages/shared';
import { subjectViewHref } from '../../../subject/subject-href';
import { subjectTabs } from '../../pages/views';
import { subjectPageQuery } from '../../pages/subject-queries';
import { subjectBody } from '../../pages/subject-read';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import { EditionTranslatorCredit, editionTranslatorScope } from '../credit-inspection/edition-translator';
import { editionTranslatorProperty } from './presentation';
import { literaryGrain, literarySelected, type LiteraryRow } from './model';
import { literaryDestination } from './navigation';
import type { Locale } from '../../../paraglide/runtime.js';
import { editionClue, editionDescriptionLabel } from '../../pages/work-description';
import type { EditionPick } from './edition-filter-visit';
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

export type EditionScope = {
  work: string;
  rootTitles: readonly string[];
  locale: string;
  context: SelectedContext | null | undefined;
  realm: string | undefined;
  viewer: string | null;
  digest: string;
  reader: Reader;
};
export type Candidate = EditionPick & { source: LiteraryRow | undefined };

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
    'schema:publisher': m.literary_edition_catalogue_publisher({}, o),
    'schema:datePublished': m.book_overview_published({}, o),
    'schema:numberOfPages': undefined,
    'schema:isbn': 'ISBN',
    [editionTranslatorProperty]: m.literary_edition_compare_translator({}, o),
  };

  const label = current ? pageText(body.subject.labels, locale) : row.source?.label;
  const title = label?.text || m.subject_value_unlabelled({}, o);
  const summary = current && body.summary?.id === row.id && body.summary.type === row.type ? body.summary : undefined;
  const clue = editionClue(scope.rootTitles, title, summary?.description);
  const description = clue ?? editionDescriptionLabel(summary?.description, title);
  const cover = summary?.cover?.withheld && reader.suitability !== 'show' ? undefined : summary?.cover;
  const href = literaryDestination(row.id, title, locale, row.returnTo, realm, context);
  const heading = (
    <div className="flex min-w-0 items-start gap-2">
      {cover && (
        <Cover
          subject={{ id: row.id, title, types: [row.type] }}
          size="xs"
          cover={cover}
          suitability={reader.suitability}
          src={coverSrc}
          className="max-w-8 rounded-sm sm:max-w-10"
          decorative
        />
      )}
      <div className="min-w-0">
        <h3 lang={clue ? summary?.description?.language : label?.lang} className="break-words font-medium">
          {current ? (
            <a
              href={href}
              title={title}
              aria-label={clue ? (title.endsWith(' — ' + clue) ? title : title + ' · ' + clue) : undefined}
              className="font-semibold underline-offset-4 hover:underline focus-visible:underline"
            >
              {ordinal && (
                <span className="me-1 text-xs font-medium text-muted-foreground" aria-hidden>
                  #{ordinal}
                </span>
              )}
              {clue ?? title}
            </a>
          ) : (
            title
          )}
        </h3>
        {!clue && description && <p className="text-sm text-muted-foreground">{description}</p>}
        {current && <RecordedBookLength subject={body.subject} reader={reader} locale={locale} />}
      </div>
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
                            link={PlainLink}
                          />
                        ) : property === 'schema:datePublished' &&
                          statement.property.data_type === 'time' &&
                          statement.value.type === 'value' ? (
                          <ReadingDate value={statement.value.content} locale={locale} />
                        ) : (
                          (workQuantity(statement, locale) ?? (
                            <CandidateValue snak={statement} locale={locale} related={body.related} />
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
    cover,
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

type ComparisonReadingProps = { edition: Candidate; locale: Locale; row: string };

function ColumnReadingOptions(props: ComparisonReadingProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="secondary"
        type="button"
        aria-expanded={open}
        aria-describedby={props.row}
        className="ui-control max-w-full whitespace-normal"
        onClick={() => setOpen(!open)}
      >
        {m.literary_edition_reading({}, { locale: props.locale })}
        <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
      </Button>
      {open && <ComparisonReading {...props} />}
    </>
  );
}

function ComparisonReading({ edition, locale, row }: ComparisonReadingProps) {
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

export function EditionComparison({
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
  cite: (() => void) | undefined;
  notes: (row: LiteraryRow) => string[];
  scope: EditionScope;
  instance: string;
  owner: string;
  visit: EditionVisit | undefined;
  ordinal: (row: Candidate) => number | undefined;
  remember: (event?: MouseEvent, returnTo?: string) => void;
}) {
  const { locale, viewer, realm } = scope;
  const o = { locale: locale as never };
  const [view, setView] = useState(visit ? 'chapters' : 'details');
  const grid = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(false);
  const visited = useVisitedTabs(view);
  const tabStyle = 'min-h-9 flex-auto whitespace-normal';
  const columns = useColumns(rows, scope, instance, ordinal);
  const cues = (row: Candidate) => (row.source ? notes(row.source) : []);
  return (
    <Tabs
      value={view}
      onValueChange={(value) => {
        if (value === 'details' || value === 'chapters' || value === 'reading') setView(value);
      }}
      className="@container min-w-0 gap-3"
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
        {view === 'details' && columns.length === 3 && (
          <Button
            type="button"
            variant="ghost"
            aria-controls={instance + '-details'}
            className="ui-control-sm ms-auto gap-1 rounded-md px-1.5 text-destination @min-[39rem]:hidden"
            onClick={() => {
              const el = grid.current;
              if (el) el.scrollLeft = atEnd ? 0 : el.scrollWidth;
            }}
          >
            {atEnd && <ArrowLeft aria-hidden />}
            {m.literary_edition_column({ number: atEnd ? 1 : 3 }, o)}
            {!atEnd && <ArrowRight aria-hidden />}
          </Button>
        )}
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
          ref={grid}
          id={instance + '-details'}
          onScroll={(event) => {
            const { scrollLeft, scrollWidth, clientWidth } = event.currentTarget;
            setAtEnd(scrollLeft > (scrollWidth - clientWidth) / 2);
          }}
          tabIndex={rows.length === 3 ? 0 : -1}
          className="grid min-w-0 snap-x auto-cols-[minmax(min(12rem,calc((100%_-_1rem)/2)),1fr)] grid-flow-col gap-x-4 gap-y-3 overflow-x-auto p-1 pb-4"
          style={{ gridTemplateRows: `repeat(${fields.length + 1}, auto)` }}
        >
          {columns.map(({ id, heading, status, facts }, index) => (
            <article key={id} className="row-span-full grid min-w-0 snap-start grid-rows-subgrid wrap-anywhere">
              <div className="min-w-0 space-y-2" onClickCapture={(event) => remember(event, rows[index]!.returnTo)}>
                <div id={instance + id}>{heading}</div>
                {facts && view === 'details' && (
                  <ColumnReadingOptions edition={rows[index]!} locale={locale as Locale} row={instance + id} />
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

export function ManageEditions({
  chosen,
  incoming,
  scope,
  update,
}: {
  chosen: Candidate[];
  incoming?: Candidate | undefined;
  scope: EditionScope;
  update(index: number): void;
}) {
  const instance = useId();
  const columns = useColumns(incoming ? [...chosen, incoming] : chosen, scope, instance, () => undefined);
  const o = { locale: scope.locale as Locale };
  const replacement = incoming && columns.at(-1);
  return (
    <div className="min-w-0 space-y-3">
      {replacement && (
        <div className="min-w-0 border-b pb-3">
          {replacement.status ?? (
            <p className="font-semibold wrap-anywhere">{replacement.description || replacement.title}</p>
          )}
        </div>
      )}
      <ol className="divide-y">
        {columns.slice(0, chosen.length).map(({ id, title, description, status, cover }, index) => (
          <li key={id} className="flex min-w-0 items-center gap-3 py-3">
            {cover && (
              <Cover
                subject={{ id, title, types: [chosen[index]!.type] }}
                size="xs"
                cover={cover}
                suitability={scope.reader.suitability}
                src={coverSrc}
                decorative
              />
            )}
            <div id={instance + id} className="min-w-0 flex-1 text-sm wrap-anywhere">
              <p className="font-medium">
                #{index + 1} {description || title}
              </p>
              {description && !title.endsWith(' — ' + description) && <p className="text-muted-foreground">{title}</p>}
              {status}
            </div>
            <Button
              aria-describedby={instance + id}
              type="button"
              variant="secondary"
              className="ui-control rounded-md"
              disabled={!!replacement && !replacement.facts}
              onClick={() => update(index)}
            >
              {incoming ? m.catalogue_terms_replace({}, o) : m.literary_edition_remove({}, o)}
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The result list is the picker. Keep only exact references across filtered and native pages. */
