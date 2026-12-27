import { useRef, useState } from 'react';
import { useVisitedTabs } from '@rezics/ui/hooks/use-visited-tabs';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@rezics/ui/shadcn/tabs';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowDown, ArrowUp, FileDown, Trash2 } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { formatBibliography, formatCsl, type BibliographySources } from './format';
import { CitationPreview } from './preview';
import { maxCitations, type Row } from './project';

export function Bibliography({
  rows,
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
  locale: Locale;
  locked: boolean;
  focusRow: number | null;
  edit: (i: number) => void;
  again: (i: number) => void;
  move: (from: number, to: number) => void;
  remove: (i: number) => void;
  preview: () => void;
  save: () => void;
  undo: (() => void) | undefined;
}) {
  const o = { locale };
  const ids = rows.map((row) => row.id);
  return (
    <section className="grid min-w-0 content-start gap-3" aria-label={m.cite_bibliography({}, o)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold tracking-tight">{m.cite_bibliography({}, o)}</h2>
        <span className="text-sm text-muted-foreground tabular-nums">
          {rows.length} / {maxCitations}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button className="ui-control" type="button" onClick={preview} disabled={locked || !rows.length}>
          {m.cite_export({}, o)}
        </Button>
        <Button className="ui-control" variant="outline" type="button" onClick={save} disabled={locked || !rows.length}>
          <FileDown aria-hidden />
          {m.cite_save({}, o)}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{locked ? m.cite_finish({}, o) : m.cite_file_hint({}, o)}</p>
      {undo && !locked && (
        <div className="flex items-center justify-between gap-2 text-sm" role="status">
          {m.cite_removed({}, o)}
          <Button type="button" variant="outline" className="ui-control-sm" onClick={undo}>
            {m.curation_puck_undo({}, o)}
          </Button>
        </div>
      )}
      <ol className="divide-y border-t">
        {rows.map((row, index) => {
          const { source, location } = row;
          const label = source?.title || shortenIdentifier(row.id, ids);
          return (
            <li
              key={JSON.stringify([row.id, location])}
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
                      source.isbn ? `ISBN ${source.isbn}` : source.details?.split('\n')[0],
                      rows.some((other) => other.id !== row.id && other.source?.title === source.title) &&
                        shortenIdentifier(row.id, ids),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                {location && (
                  <p className="text-sm">
                    <bdi>{location}</bdi>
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
                  {(
                    [
                      [m.condition_languages_up({}, o), ArrowUp, index === 0, () => move(index, index - 1)],
                      [
                        m.condition_languages_down({}, o),
                        ArrowDown,
                        index === rows.length - 1,
                        () => move(index, index + 1),
                      ],
                      [m.condition_languages_remove_action({}, o), Trash2, false, () => remove(index)],
                    ] as const
                  ).map(([action, Icon, disabled, run]) => (
                    <Button
                      key={action}
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="ui-touch-target"
                      title={action}
                      aria-label={`${action} ${index + 1}`}
                      disabled={locked || disabled}
                      onClick={run}
                    >
                      <Icon aria-hidden />
                    </Button>
                  ))}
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
  locale,
  origin,
  numbered,
  toggle,
  download,
  close,
}: {
  rows: Row[];
  locale: Locale;
  origin: string;
  numbered: boolean;
  toggle: () => void;
  download: (text: string, format: 'text' | 'csl') => void;
  close: () => void;
}) {
  const o = { locale };
  const [format, setFormat] = useState('text');
  const visited = useVisitedTabs(format);
  const checked = formatBibliography(rows, locale, origin, numbered);
  return (
    <section className="grid min-w-0 gap-3">
      {checked ? (
        <Tabs value={format} onValueChange={(value) => setFormat(String(value))} className="min-w-0 gap-3">
          <TabsList
            className="max-w-full flex-wrap group-data-horizontal/tabs:h-auto [&>button]:min-h-8"
            aria-label={m.asset_search_format({}, o)}
          >
            <TabsTrigger value="text">{m.editor_preferences_plain({}, o)}</TabsTrigger>
            <TabsTrigger value="inline">{m.cite_inline({}, o)}</TabsTrigger>
            <TabsTrigger value="csl">CSL-JSON</TabsTrigger>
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
            <InlinePreview checked={checked} locale={locale} download={(text) => download(text, 'text')} />
          </TabsContent>
          <TabsContent value="csl" keepMounted={visited.includes('csl')} className="min-w-0">
            <CslPreview
              sources={checked.sources}
              locale={locale}
              origin={origin}
              download={(text) => download(text, 'csl')}
            />
          </TabsContent>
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
  checked,
  locale,
  download,
}: {
  checked: NonNullable<ReturnType<typeof formatBibliography>>;
  locale: Locale;
  download: (text: string) => void;
}) {
  const o = { locale };
  const first = useRef<HTMLSpanElement>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const { markers } = checked.inline;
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
            <Field key={index} orientation="horizontal">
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

function CslPreview({
  sources,
  locale,
  origin,
  download,
}: {
  sources: BibliographySources;
  locale: Locale;
  origin: string;
  download: (text: string) => void;
}) {
  const o = { locale };
  const result = formatCsl(sources, origin);
  if (result.oversized !== undefined)
    return <p role="alert">{m.cite_csl_oversized({ position: result.oversized }, o)}</p>;
  const { text } = result;
  const review = sources.filter(({ source }) => source.csl?.type === 'webpage' || source.missing.length);
  const citations = sources.reduce((sum, entry) => sum + entry.positions.length, 0);
  return (
    <div className="grid min-w-0 gap-3">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold">{m.cite_csl_summary({ sources: sources.length, citations }, o)}</h2>
        <p>{m.cite_csl_hint({}, o)}</p>
        <p className="text-muted-foreground">{m.cite_csl_locations({}, o)}</p>
      </div>
      {review.length > 0 && (
        <NativeDisclosure label={m.cite_csl_review({ count: review.length }, o)}>
          <ul className="divide-y">
            {review.map(({ source, positions }) => (
              <li className="py-2" key={source.id}>
                <bdi className="font-medium">
                  {positions.map((n) => '#' + n).join(', ')} · {source.title}
                </bdi>
                <p className="text-muted-foreground">
                  {source.csl?.type === 'webpage'
                    ? m.cite_csl_webpage({}, o)
                    : m.cite_csl_omitted({ fields: new Intl.ListFormat(locale).format(source.missing) }, o)}
                </p>
              </li>
            ))}
          </ul>
        </NativeDisclosure>
      )}
      <CitationPreview
        group="csl"
        locale={locale}
        shortened={false}
        text={text}
        actions={
          <Button variant="outline" type="button" className="ui-control" onClick={() => download(text)}>
            {m.cite_csl_download({}, o)}
          </Button>
        }
      />
    </div>
  );
}
