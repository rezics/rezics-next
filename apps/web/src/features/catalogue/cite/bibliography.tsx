import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowDown, ArrowUp, FileDown, Trash2 } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { formatCitation } from './format';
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
  download: (text: string) => void;
  close: () => void;
}) {
  const o = { locale };
  const entries = rows.map((row) =>
    row.source && !row.review ? formatCitation(row.source, row.location, locale, origin) : undefined,
  );
  const text = entries.map((entry, i) => `${numbered ? i + 1 + '. ' : ''}${entry?.text ?? ''}`).join('\n\n');
  return (
    <section className="grid min-w-0 gap-3">
      <h2 className="text-xl font-semibold">{m.editor_preferences_plain({}, o)}</h2>
      <p className="text-sm text-muted-foreground">{m.cite_share({}, o)}</p>
      <label className="ui-touch-target inline-flex w-fit items-center gap-2 text-sm">
        <Checkbox aria-label={m.cite_numbered({}, o)} checked={numbered} onCheckedChange={toggle} />
        {m.cite_numbered({}, o)}
      </label>
      {entries.every(Boolean) ? (
        <CitationPreview
          group
          locale={locale}
          shortened={entries.some((entry) => entry?.shortened)}
          text={text}
          actions={
            <Button variant="outline" type="button" className="ui-control" onClick={() => download(text)}>
              {m.cite_text({}, o)}
            </Button>
          }
        />
      ) : (
        <p role="alert">{m.subject_citation_unavailable({}, o)}</p>
      )}
      <Button className="ui-control w-fit" variant="ghost" type="button" onClick={close}>
        {m.access_review_edit({}, o)}
      </Button>
    </section>
  );
}
