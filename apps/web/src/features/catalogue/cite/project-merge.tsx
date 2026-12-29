import { passageLocation } from './passage';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { FolderOpen } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { productName } from '../../../shell/product-navigation';
import type { Chapter } from './chapters';
import { citationKey } from './biblatex';
import { planMerge, type Byline } from './merge';
import { maxCitations, openProject, readSources, refreshRow, type ReadSource, type Row, type Source } from './project';
import { projectCredits } from './project-review';
import { authorNames, line } from './render';

type FileList = { name: string; rows: Row[]; chapters: Chapter[] | undefined };
type Props = {
  locale: Locale;
  rows: Row[];
  numbered: boolean;
  chapters: Chapter[] | undefined;
  read: ReadSource;
  refresh: (sources: Map<string, Source | null>) => void;
  apply: (rows: Row[]) => void;
  close: () => void;
};

export function ProjectMerge({ locale, rows, chapters, numbered, read, refresh, apply, close }: Props) {
  const o = { locale };
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [file, setFile] = useState<FileList | 'loading' | 'invalid'>();
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  async function choose(selected: File) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setFile('loading');
    try {
      const { citations, chapters } = await openProject(selected);
      if (signal.aborted) return;
      const sources = await readSources(
        citations.map(({ id }) => id),
        read,
        signal,
      );
      if (signal.aborted) return;
      // A withdrawn public detail must disappear even if the reader cancels the private merge.
      refresh(sources);
      setFile({
        name: line(selected.name),
        chapters,
        rows: citations.map((row) => refreshRow(row, sources.get(row.id) ?? null)),
      });
    } catch {
      if (!signal.aborted) setFile('invalid');
    }
  }
  function cancel() {
    request.current?.abort();
    close();
  }
  return (
    <section
      className="grid min-w-0 gap-4"
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancel();
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 tabIndex={-1} ref={heading} className="scroll-mt-24 text-xl font-semibold tracking-tight outline-none">
          {m.cite_merge_open({}, o)}
        </h2>
        <Button type="button" variant="ghost" className="ui-control" onClick={cancel}>
          {m.action_cancel({}, o)}
        </Button>
      </div>
      {typeof file === 'object' ? (
        <Preview
          chapters={chapters}
          current={rows}
          file={file}
          locale={locale}
          numbered={numbered}
          apply={apply}
          cancel={cancel}
        />
      ) : (
        <>
          <p className="max-w-prose text-sm text-muted-foreground">{m.cite_merge_local({}, o)}</p>
          <input
            ref={input}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (selected) void choose(selected);
            }}
          />
          <Button
            type="button"
            variant="outline"
            className="ui-control w-fit"
            aria-disabled={file === 'loading'}
            onClick={() => file !== 'loading' && input.current?.click()}
          >
            <FolderOpen aria-hidden />
            {m.thread_portable_choose({}, o)}
          </Button>
          {file === 'loading' && <p role="status">{m.cite_checking({}, o)}</p>}
          {file === 'invalid' && <p role="alert">{m.cite_invalid_file({ product: productName('cite', locale) }, o)}</p>}
        </>
      )}
    </section>
  );
}

function Preview({
  chapters,
  current,
  file,
  numbered,
  locale,
  apply,
  cancel,
}: {
  current: Row[];
  file: FileList;
  numbered: boolean;
  chapters: Chapter[] | undefined;
  locale: Locale;
  apply: Props['apply'];
  cancel: () => void;
}) {
  const o = { locale };
  const [skipped, setSkipped] = useState(new Set<number>());
  const [bylines, setBylines] = useState(new Map<string, Byline>());
  const { groups, rows, result, additions, replacements, unresolved, ready } = planMerge(
    current,
    file.rows,
    skipped,
    bylines,
    chapters,
    file.chapters,
  );
  const start = useRef<HTMLHeadingElement>(null);
  const end = useRef<HTMLHeadingElement>(null);
  const conflictField = useRef<HTMLFieldSetElement>(null);
  const firstConflict = groups.find((group) => group.conflict && !group.choice)?.id;
  function jump(target: HTMLElement | null) {
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  }
  useLayoutEffect(() => jump(start.current), []);
  const from = m.cite_merge_file({}, o);
  const to = m.cite_merge_result({}, o);
  const summary = m.cite_merge_summary({ count: additions, names: replacements }, o);
  const over = rows.length > maxCitations;
  function markerText(row: Row, marker: (typeof result)[number]) {
    return marker?.text ?? [m.cite_draft_unused({}, o), passageLocation(row)].filter(Boolean).join(' · ');
  }
  return (
    <div className="grid min-w-0 items-start gap-6 text-sm lg:grid-cols-2 lg:gap-10">
      <div className="min-w-0 space-y-2">
        <h3 ref={start} tabIndex={-1} className="scroll-mt-44 text-lg font-semibold outline-none">
          {from} · <bdi>{file.name}</bdi>
        </h3>
        <p className="text-muted-foreground">{m.cite_merge_hint({}, o)}</p>
        {(chapters || file.chapters) && <p className="font-medium">{m.cite_draft_merge({}, o)}</p>}
        {over && <p className="font-medium text-destructive">{m.cite_merge_limit({ limit: maxCitations }, o)}</p>}
        <Button type="button" variant="link" className="ui-control lg:hidden" onClick={() => jump(end.current)}>
          {to} ({rows.length} / {maxCitations})
        </Button>
        <ul className="divide-y border-t">
          {groups.map(({ id, first, items, kept, existing, authors, conflict, choice }) => (
            <li key={id} className="min-w-0 space-y-1.5 py-4">
              <h4 className="text-base font-semibold">
                <bdi>{first.source?.title ?? id}</bdi>
              </h4>
              <p className="flex flex-wrap gap-x-2 text-muted-foreground">
                {first.source?.isbn && <span>ISBN {first.source.isbn}</span>}
                <code dir="ltr" className="text-xs select-all">
                  @{citationKey(id)}
                </code>
              </p>
              {!first.source && <p>{m.cite_merge_unavailable({}, o)}</p>}
              {kept.length > 0 && (
                <p className="text-muted-foreground">
                  {m.cite_merge_current({}, o)} ·{' '}
                  <bdi dir="ltr" className="whitespace-pre-wrap">
                    {kept.map((i) => markerText(rows[i]!, result[i])).join(' ')}
                  </bdi>
                </p>
              )}
              {items.map(({ index, row, duplicate, target, marker }) => {
                const info = (
                  <span className="min-w-0">
                    <bdi dir="ltr" className="font-medium whitespace-pre-wrap tabular-nums">
                      #{index + 1} {markerText(row, marker)}
                      {target !== undefined && ' → #' + (target + 1) + ' ' + markerText(row, result[target])}
                    </bdi>
                    {!passageLocation(row) && ' · ' + m.cite_inline_whole({}, o)}
                    {duplicate && ' · ' + m.cite_merge_duplicate({}, o)}
                    {row.review && (
                      <span className="block font-medium">
                        {m.changes_revision({ revision: String(row.revision) }, o)} · {m.reporter_status_pending({}, o)}
                      </span>
                    )}
                  </span>
                );
                return duplicate ? (
                  <p key={index} className="py-2 text-muted-foreground">
                    {info}
                  </p>
                ) : (
                  <Field key={index} orientation="horizontal">
                    <FieldLabel className="min-h-12 min-w-0 cursor-pointer gap-3 px-2 py-2">
                      <Checkbox
                        checked={!skipped.has(index)}
                        onCheckedChange={(include) => {
                          const next = new Set(skipped);
                          if (include) next.delete(index);
                          else next.add(index);
                          setSkipped(next);
                        }}
                      />
                      {info}
                    </FieldLabel>
                  </Field>
                );
              })}
              {conflict && existing ? (
                <fieldset
                  ref={id === firstConflict ? conflictField : undefined}
                  tabIndex={-1}
                  className="min-w-0 scroll-mt-24 outline-none"
                >
                  <legend className="font-medium">{m.cite_merge_authors({}, o)}</legend>
                  <RadioGroup
                    className="gap-1"
                    value={choice ?? ''}
                    aria-label={m.cite_merge_authors({}, o) + ' · ' + (first.source?.isbn ?? id)}
                    onValueChange={(value) => {
                      if (value === 'current' || value === 'file') setBylines(new Map(bylines).set(id, value));
                    }}
                  >
                    {(
                      [
                        ['current', existing, m.cite_merge_current({}, o)],
                        ['file', first, from],
                      ] as const
                    ).map(([value, row, label]) => (
                      <label
                        key={value}
                        className="ui-touch-target flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted has-[[data-checked]]:bg-muted"
                      >
                        <RadioGroupItem value={value} />
                        <span className="min-w-0">
                          <span className="block font-semibold">{label}</span>
                          <bdi className="whitespace-pre-wrap">
                            {projectCredits(row, locale) ?? m.cite_merge_none({}, o)}
                          </bdi>
                        </span>
                      </label>
                    ))}
                  </RadioGroup>
                </fieldset>
              ) : (
                authors && (
                  <p>
                    {m.cite_author_label({}, o)} · <bdi>{authorNames(authors)}</bdi>
                  </p>
                )
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0 space-y-3 border-t pt-4 lg:border-s lg:border-t-0 lg:ps-8 lg:pt-0">
        <h3 ref={end} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold outline-none">
          {to} · {rows.length} / {maxCitations}
        </h3>
        <p className="text-muted-foreground">
          {m.editor_preferences_plain({}, o)} ·{' '}
          {numbered ? m.cite_history_numbered({}, o) : m.cite_history_unnumbered({}, o)}
        </p>
        <ol className="divide-y border-y">
          {rows.map(({ id, source, authors, review }, index) => (
            <li key={index} className="space-y-1 py-2">
              <p className="font-medium">
                <bdi dir="ltr" className="whitespace-pre-wrap">
                  #{index + 1} {markerText(rows[index]!, result[index])}
                </bdi>{' '}
                · <bdi>{source?.title ?? id}</bdi>
              </p>
              <p className="flex flex-wrap gap-x-2 text-muted-foreground">
                {source?.isbn && <span>ISBN {source.isbn}</span>}
                <code dir="ltr" className="text-xs select-all">
                  @{citationKey(id)}
                </code>
              </p>
              {authors && (
                <p>
                  <bdi>{authorNames(authors)}</bdi>
                </p>
              )}
              {review && <p className="font-medium">{m.reporter_status_pending({}, o)}</p>}
            </li>
          ))}
        </ol>
        <div role="status" className="space-y-1">
          <p className="font-medium">{summary}</p>
          {over && <p className="text-destructive">{m.cite_merge_limit({ limit: maxCitations }, o)}</p>}
          {!!unresolved && <p>{m.cite_merge_resolve({ count: unresolved }, o)}</p>}
          {!over && !unresolved && !ready && <p>{m.cite_merge_unchanged({}, o)}</p>}
          {rows.some((row) => row.review) && <p>{m.cite_review({}, o)}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" className="ui-control" disabled={!ready} onClick={() => apply(rows)}>
            {m.cite_merge_apply({}, o)}
          </Button>
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => jump((!over && conflictField.current) || start.current)}
          >
            {m.library_selection_review({}, o)}
          </Button>
          <Button type="button" className="ui-control" variant="ghost" onClick={cancel}>
            {m.action_cancel({}, o)}
          </Button>
        </div>
      </div>
    </div>
  );
}
