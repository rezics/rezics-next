import { passageKey, passageLocation, passagePath } from './passage';
import { Fragment, useRef, useState, type ReactNode } from 'react';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { FileDown, ListOrdered } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { editionLength, authorNames, needsAuthors, formatBibliography, formatCsl } from './format';
import { formatBiblatex } from './biblatex';
import { orderOf, type Chapter } from './chapters';
import { Chicago } from './book-note';
import type { ExportReturn } from './editor';
import { PandocCitation } from './pandoc-citation';
import { OrderActions } from './order-actions';
import { CitationPreview } from './preview';
import { maxCitations, type Row } from './project';

export function Bibliography({
  rows,
  chapters,
  arrange,
  writing,
  locale,
  locked,
  focusRow,
  edit,
  again,
  move,
  remove,
  preview,
  save,
  undo,
}: {
  rows: Row[];
  chapters: Chapter[] | undefined;
  arrange: () => void;
  writing: ReactNode;
  locale: Locale;
  locked: boolean;
  focusRow: number | null;
  edit: (i: number) => void;
  again: (i: number) => void;
  move: (from: number, to: number) => void;
  remove: (i: number) => void;
  preview: () => void;
  save: () => void;
  undo: { action: 'remove' | 'merge' | 'chapters'; restore: () => void } | undefined;
}) {
  const o = { locale };
  const heading = chapters ? m.cite_draft_pool({}, o) : m.cite_bibliography({}, o);
  const order = orderOf(rows, chapters);
  const ids = rows.map((row) => row.id);
  const sources = rows.flatMap(({ video }) => (video?.sourceId ? [video.sourceId] : []));
  return (
    <section className="grid min-w-0 content-start gap-3" aria-label={heading}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{heading}</h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {rows.length} / {maxCitations}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="ui-control" type="button" onClick={preview} disabled={locked || !rows.length}>
          {m.cite_export({}, o)}
        </Button>
        <Button
          className="ui-control"
          variant="outline"
          type="button"
          onClick={arrange}
          disabled={locked || !rows.length}
        >
          <ListOrdered aria-hidden />
          {m.cite_draft_order({}, o)}
        </Button>
        <Button className="ui-control" variant="outline" type="button" onClick={save} disabled={locked || !rows.length}>
          <FileDown aria-hidden />
          {m.cite_save({}, o)}
        </Button>
        {writing}
      </div>
      <p className="text-sm text-muted-foreground">
        {locked ? m.cite_finish({}, o) : chapters ? m.cite_draft_active({}, o) : m.cite_file_hint({}, o)}
      </p>
      {undo && !locked && (
        <div className="flex items-center justify-between gap-2 text-sm" role="status">
          {undo.action === 'chapters'
            ? m.cite_draft_done({}, o)
            : undo.action === 'merge'
              ? m.cite_merge_done({}, o)
              : m.cite_removed({}, o)}
          <Button type="button" variant="outline" className="ui-control-sm" onClick={undo.restore}>
            {m.curation_puck_undo({}, o)}
          </Button>
        </div>
      )}
      <ol className="divide-y border-t">
        {rows.map((row, index) => {
          const { source } = row;
          const location = passageLocation(row, sources);
          const uses = order.filter((i) => i === index).length;
          const label = source?.title || shortenIdentifier(row.id, ids);
          return (
            <li
              key={passageKey(row)}
              className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 py-3 aria-current:bg-muted/50"
              aria-current={index === focusRow ? 'step' : undefined}
            >
              <span className="pt-0.5 font-medium text-muted-foreground tabular-nums">{index + 1}.</span>
              <div className="min-w-0 space-y-1">
                <h3 className="leading-snug font-medium">
                  <bdi>{label}</bdi>
                </h3>
                {source && (
                  <p className="line-clamp-2 text-sm text-muted-foreground">
                    {[
                      source.type,
                      editionLength(source, locale),
                      source.isbn ? `ISBN ${source.isbn}` : source.details?.split('\n')[0],
                      rows.some((other) => other.id !== row.id && other.source?.title === source.title) &&
                        shortenIdentifier(row.id, ids),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {row.authors && (
                  <p className="line-clamp-2 text-sm">
                    <span className="font-medium">{m.cite_author_label({}, o)}</span> ·{' '}
                    <bdi>{authorNames(row.authors)}</bdi>
                  </p>
                )}
                {location && (
                  <p className="text-sm">
                    <bdi>{location}</bdi>
                  </p>
                )}
                {source && row.video && !row.review && (
                  <a
                    className="ui-touch-target inline-flex items-center text-sm underline underline-offset-4"
                    href={passagePath(source.path, row.video)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {m.document_video_open({}, o)}
                    <span className="sr-only"> · {m.catalogue_context_new_tab({}, o)}</span>
                  </a>
                )}
                {chapters && (
                  <p className="text-sm font-medium">
                    {uses ? m.cite_draft_uses({ count: uses }, o) : m.cite_draft_unused({}, o)}
                  </p>
                )}
                {!source ? (
                  <p className="text-sm font-medium">{m.cite_unavailable({}, o)}</p>
                ) : (
                  row.review && <p className="text-sm font-medium">{m.cite_changed({}, o)}</p>
                )}
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    className="ui-control-sm"
                    variant={row.review ? 'outline' : 'ghost'}
                    type="button"
                    size="sm"
                    disabled={locked}
                    onClick={() => edit(index)}
                  >
                    {m.library_collection_edit({}, o)}
                    <span className="sr-only"> {index + 1}</span>
                  </Button>
                  {source && !row.review && rows.length < maxCitations && (
                    <Button
                      type="button"
                      variant="ghost"
                      className="ui-control-sm"
                      size="sm"
                      disabled={locked}
                      onClick={() => again(index)}
                    >
                      {m.cite_again({}, o)}
                      <span className="sr-only"> {index + 1}</span>
                    </Button>
                  )}
                  <span className="me-auto" />
                  <OrderActions
                    removable={!chapters || !uses}
                    locale={locale}
                    index={index}
                    length={rows.length}
                    locked={locked}
                    label={String(index + 1)}
                    move={move}
                    remove={remove}
                  />
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

export function Output({
  rows,
  chapters,
  locale,
  origin,
  start,
  correct,
  numbered,
  toggle,
  download,
  close,
}: {
  rows: Row[];
  locale: Locale;
  origin: string;
  chapters: Chapter[] | undefined;
  start: 'text' | 'inline' | ExportReturn;
  correct: (index: number, format: ExportReturn) => void;
  numbered: boolean;
  toggle: () => void;
  download: (text: string, format: 'text' | 'csl' | 'bib') => boolean;
  close: () => void;
}) {
  const o = { locale };
  const [format, setFormat] = useState<string>(typeof start === 'object' ? 'chicago' : start);
  const visited = useVisitedTabs(format);
  const checked = formatBibliography(rows, locale, origin, numbered);
  return (
    <section className="grid min-w-0 gap-3">
      {checked ? (
        <Tabs
          value={format}
          onValueChange={(value) => setFormat(String(value))}
          className="@container/export min-w-0 gap-3"
        >
          <TabsList
            className="grid w-full max-w-full grid-cols-6 rounded-2xl group-data-horizontal/tabs:h-auto @md/export:flex @md/export:w-fit [&>button]:h-auto [&>button]:min-h-8 [&>button]:flex-auto [&>button]:pointer-coarse:min-h-11"
            aria-label={m.asset_search_format({}, o)}
          >
            <TabsTrigger value="text" className="col-span-2 whitespace-normal">
              {m.editor_preferences_plain({}, o)}
            </TabsTrigger>
            <TabsTrigger value="inline" className="col-span-2 whitespace-normal">
              {m.cite_inline({}, o)}
            </TabsTrigger>
            <TabsTrigger value="chicago" className="col-span-2">
              Chicago
            </TabsTrigger>
            <TabsTrigger value="csl" className="col-span-3">
              CSL-JSON
            </TabsTrigger>
            <TabsTrigger value="bib" className="col-span-3">
              BibLaTeX
            </TabsTrigger>
          </TabsList>
          <TabsContent value="text" keepMounted={visited.includes('text')} className="grid min-w-0 gap-3">
            <p className="text-muted-foreground">{m.cite_share({}, o)}</p>
            <label className="ui-touch-target inline-flex w-fit items-center gap-2">
              <Checkbox aria-label={m.cite_numbered({}, o)} checked={numbered} onCheckedChange={toggle} />
              {m.cite_numbered({}, o)}
            </label>
            <TextPreview entry={checked} locale={locale} download={(text) => download(text, 'text')} />
          </TabsContent>
          <TabsContent value="inline" keepMounted={visited.includes('inline')} className="min-w-0">
            <InlinePreview
              chapters={chapters}
              checked={checked}
              locale={locale}
              download={(text) => download(text, 'text')}
            />
          </TabsContent>
          <TabsContent value="chicago" keepMounted={visited.includes('chicago')} className="min-w-0">
            <Chicago
              checked={checked}
              locale={locale}
              initial={typeof start === 'object' ? start.position : 0}
              startList={typeof start === 'object' && !!start.bibliography}
              edit={(position, focus, bibliography = false) => correct(position, { position, focus, bibliography })}
            />
          </TabsContent>
          {(['csl', 'bib'] as const).map((kind) => (
            <TabsContent key={kind} value={kind} keepMounted={visited.includes(kind)} className="min-w-0">
              <StructuredPreview
                kind={kind}
                correct={(index) => correct(index, kind)}
                checked={checked}
                locale={locale}
                origin={origin}
                download={(text) => download(text, kind)}
              />
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        <p role="alert">{m.subject_citation_unavailable({}, o)}</p>
      )}
      <Button className="ui-control w-fit" variant="ghost" type="button" onClick={close}>
        {m.access_review_edit({}, o)}
      </Button>
    </section>
  );
}

function TextPreview({
  entry,
  locale,
  download,
}: {
  entry: { text: string; shortened: boolean };
  locale: Locale;
  download: (text: string) => void;
}) {
  return (
    <CitationPreview
      group="text"
      locale={locale}
      text={entry.text}
      shortened={entry.shortened}
      actions={
        <Button type="button" className="ui-control" variant="outline" onClick={() => download(entry.text)}>
          {m.cite_text({}, { locale })}
        </Button>
      }
    />
  );
}

function InlinePreview({
  chapters,
  checked,
  locale,
  download,
}: {
  chapters: Chapter[] | undefined;
  checked: NonNullable<ReturnType<typeof formatBibliography>>;
  locale: Locale;
  download: (text: string) => void;
}) {
  const o = { locale };
  const first = useRef<HTMLSpanElement>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const { markers } = checked.inline;
  const headings = chapters?.flatMap(({ title, passages }, i) =>
    passages.map((_, j) =>
      j === 0 ? [m.cite_draft_chapter({ number: i + 1 }, o), title].filter(Boolean).join(' · ') : '',
    ),
  );
  const ids = checked.sources.map(({ source }) => source.id);
  const citation = markers
    .filter((_, i) => selected.includes(i))
    .map((marker) => marker.text)
    .join(' ');
  return (
    <div className="grid min-w-0 gap-3">
      <fieldset className="min-w-0">
        <legend className="mb-2 font-medium">{m.cite_inline_hint({}, o)}</legend>
        <div className="max-h-[34dvh] divide-y overflow-y-auto border-y">
          {markers.map(({ source, location, text }, index) => (
            <Fragment key={index}>
              {headings?.[index] && (
                <h3 className="bg-muted px-2 py-1.5 text-sm font-semibold">
                  <bdi>{headings[index]}</bdi>
                </h3>
              )}
              <Field orientation="horizontal">
                <FieldLabel className="min-h-12 min-w-0 cursor-pointer gap-3 px-2 py-2">
                  <Checkbox
                    ref={index === 0 ? first : undefined}
                    checked={selected.includes(index)}
                    onCheckedChange={(include) =>
                      setSelected((current) => (include ? [...current, index] : current.filter((i) => i !== index)))
                    }
                  />
                  <span className="min-w-0">
                    <span className="block font-medium tabular-nums">
                      <bdi dir="ltr">{text}</bdi>
                      {!location && ' ' + m.cite_inline_whole({}, o)}
                    </span>
                    <span className="font-normal text-muted-foreground">
                      <bdi>{source.title}</bdi> · {source.isbn ? 'ISBN ' + source.isbn : source.type}
                      {checked.sources.some(
                        (item) => item.source.id !== source.id && item.source.title === source.title,
                      ) && ' · ' + shortenIdentifier(source.id, ids)}
                    </span>
                  </span>
                </FieldLabel>
              </Field>
            </Fragment>
          ))}
        </div>
      </fieldset>
      {citation && (
        <CitationPreview
          group="inline"
          locale={locale}
          text={citation}
          shortened={false}
          actions={
            <Button
              type="button"
              className="ui-control"
              variant="ghost"
              onClick={() => {
                setSelected([]);
                first.current?.focus();
              }}
            >
              {m.collection_workbench_clear_selection({}, o)}
            </Button>
          }
        />
      )}
      <NativeDisclosure label={m.cite_inline_list({ count: ids.length }, o)}>
        <div className="grid min-w-0 gap-3">
          <TextPreview entry={checked.inline} locale={locale} download={download} />
        </div>
      </NativeDisclosure>
      <p className="text-muted-foreground">{m.cite_inline_refresh({}, o)}</p>
    </div>
  );
}

function StructuredPreview({
  kind,
  correct,
  checked,
  locale,
  origin,
  download,
}: {
  correct: (index: number) => void;
  kind: 'bib' | 'csl';
  checked: NonNullable<ReturnType<typeof formatBibliography>>;
  locale: Locale;
  origin: string;
  download: (text: string) => boolean;
}) {
  const o = { locale };
  const [failed, setFailed] = useState(false);
  const { sources } = checked;
  const ids = sources.map(({ source }) => source.id);
  function edition(source: (typeof sources)[number]['source']) {
    return sources.some(({ source: other }) => other.id !== source.id && other.title === source.title)
      ? ' · ' + shortenIdentifier(source.id, ids)
      : '';
  }
  const bib = kind === 'bib';
  const result = bib ? formatBiblatex(sources, origin) : formatCsl(sources, origin);
  if (result.oversized !== undefined)
    return <p role="alert">{m.cite_csl_oversized({ position: result.oversized }, o)}</p>;
  const { text } = result;
  const review = sources.flatMap(({ source, positions, authors }) => {
    const missing = source.missing.filter((field) => !authors || field.name !== 'author').map((field) => field.label);
    return source.csl?.type === 'webpage' || missing.length || (needsAuthors(source) && !authors)
      ? [{ source, positions, missing, authors }]
      : [];
  });
  const supplied = sources.flatMap(({ source, positions, authors }) =>
    authors ? [{ source, positions, authors }] : [],
  );
  const citations = sources.reduce((sum, entry) => sum + entry.positions.length, 0);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{m.cite_csl_summary({ sources: sources.length, citations }, o)}</h2>
        <p>{bib ? m.cite_bib_hint({}, o) : m.cite_csl_hint({}, o)}</p>
        {!bib && <p className="text-muted-foreground">{m.cite_csl_locations({}, o)}</p>}
      </div>
      {bib && <PandocCitation checked={checked} locale={locale} />}
      {supplied.length > 0 && (
        <NativeDisclosure open={!bib} label={m.cite_author_label({}, o)}>
          {supplied.map(({ source, positions, authors }) => (
            <div key={source.id} className="flex flex-wrap items-center justify-between gap-x-2">
              <div className="min-w-0 flex-1">
                <span className="text-muted-foreground">
                  {positions.map((n) => '#' + n).join(', ')} · <bdi>{source.title}</bdi>
                  {edition(source)}
                </span>
                <p>
                  <bdi>{authorNames(authors)}</bdi>
                </p>
              </div>
              <Button
                type="button"
                className="ui-control-sm"
                size="sm"
                variant="link"
                onClick={() => correct(positions[0]! - 1)}
              >
                {m.library_collection_edit({}, o)}
                <span className="sr-only"> · #{positions[0]}</span>
              </Button>
            </div>
          ))}
        </NativeDisclosure>
      )}
      {review.length > 0 && (
        <NativeDisclosure label={m.cite_csl_review({ count: review.length }, o)}>
          <ul className="divide-y">
            {review.map(({ source, positions, missing, authors }) => (
              <li className="py-2" key={source.id}>
                <bdi className="font-medium">
                  {positions.map((n) => '#' + n).join(', ')} · {source.title}
                  {edition(source)}
                </bdi>
                <p className="text-muted-foreground">
                  {source.isbn && <span className="block">ISBN {source.isbn}</span>}
                  {source.csl?.type === 'webpage'
                    ? m.cite_csl_webpage({}, o)
                    : missing.length > 0 &&
                      m.cite_csl_omitted({ fields: new Intl.ListFormat(locale).format(missing) }, o)}
                </p>
                {needsAuthors(source) && !authors && (
                  <Button
                    type="button"
                    className="ui-control-sm mt-1"
                    size="sm"
                    variant="outline"
                    onClick={() => correct(positions[0]! - 1)}
                  >
                    {m.cite_author_add({}, o)}
                    <span className="sr-only"> · #{positions[0]}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </NativeDisclosure>
      )}
      <CitationPreview
        group={kind}
        locale={locale}
        shortened={false}
        text={text}
        actions={
          <Button variant="outline" type="button" className="ui-control" onClick={() => setFailed(!download(text))}>
            {bib ? m.cite_bib_download({}, o) : m.cite_csl_download({}, o)}
          </Button>
        }
      />
      {failed && <p role="alert">{m.literary_reader_citation_download_failed({}, o)}</p>}
      {bib && <p className="text-muted-foreground">{m.cite_bib_refresh({}, o)}</p>}
    </div>
  );
}
