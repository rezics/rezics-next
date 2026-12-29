import { useLayoutEffect, useRef, useState } from 'react';
import { ChoiceField } from '@rezics/ui/choice-field';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Plus } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { chapterLimit, chapterMarkers, titleLimit, useLimit, type Chapter } from './chapters';
import { line, validLocation } from './format';
import { OrderActions } from './order-actions';
import { LocationField } from './preview';
import { passageKey, passageLocation } from './passage';
import { maxCitations, type Row } from './project';

function moved<T>(items: T[], from: number, to: number) {
  const result = [...items];
  result.splice(to, 0, ...result.splice(from, 1));
  return result;
}

type Placement = { chapter: number; target: number; at: number; index: number; location: string };

export function ChapterOrder({
  locale,
  rows,
  chapters,
  apply,
  cancel,
}: {
  locale: Locale;
  rows: Row[];
  chapters: Chapter[] | undefined;
  apply: (rows: Row[], chapters?: Chapter[]) => void;
  cancel: () => void;
}) {
  const o = { locale };
  const [pool, setPool] = useState(rows);
  const [parts, setParts] = useState<Chapter[]>(chapters ?? [{ title: '', passages: rows.map((_, i) => i + 1) }]);
  const [edit, setEdit] = useState<Placement>();
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLDivElement>(null);
  const editing = !!edit;
  const review = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({ block: 'start' });
  }, []);
  useLayoutEffect(() => {
    picker.current?.focus();
  }, [editing]);
  function focus(chapter: number, at?: number) {
    requestAnimationFrame(() => {
      const section = panel.current?.querySelectorAll('section')[chapter];
      const target =
        at === undefined
          ? section?.querySelector('input')
          : section?.querySelectorAll('li')[at]?.querySelector('button');
      (target ?? section?.querySelector<HTMLButtonElement>('[data-add]') ?? heading.current)?.focus();
    });
  }

  const before = chapterMarkers(rows, chapters);
  const after = chapterMarkers(pool, parts);
  const byId = (markers: typeof before) => new Map(markers.map(({ index, number }) => [pool[index]!.id, number]));
  const previous = byId(before);
  const next = byId(after);
  const ids = [...new Set([...next.keys(), ...pool.map((row) => row.id)])];
  const unused = m.cite_draft_unused({}, o);
  function sourceName(row: Row) {
    const { id, source } = row;
    if (!source) return shortenIdentifier(id, ids);
    const ambiguous = pool.some((other) => other.id !== id && other.source?.title === source.title);
    return [source.title, source.isbn && 'ISBN ' + source.isbn, ambiguous && shortenIdentifier(id, ids)]
      .filter(Boolean)
      .join(' · ');
  }
  function changeChapter(i: number, updates: Partial<Chapter>) {
    setParts(parts.map((part, index) => (i === index ? { ...part, ...updates } : part)));
  }
  function start(chapter: number, at: number) {
    const index = (parts[chapter]!.passages[at] ?? 1) - 1;
    setEdit({ chapter, target: chapter, at, index, location: pool[index]!.location });
  }
  function finish() {
    if (edit) focus(edit.chapter, edit.at);
    setEdit(undefined);
  }
  function passageEditor(draft: Placement) {
    const { chapter, target, at, index, location } = draft;
    const selected = pool[index]!;
    const existing = pool.findIndex((row) => passageKey(row) === passageKey({ ...selected, location: line(location) }));
    const full = existing < 0 && pool.length >= maxCitations;
    function save() {
      if (!validLocation(location) || full) return;
      if (existing < 0) setPool([...pool, { ...selected, location: line(location) }]);
      const slot = (existing < 0 ? pool.length : existing) + 1;
      const destination = target === chapter ? at : parts[target]!.passages.length;
      const updated = parts.map((part) => ({ ...part, passages: [...part.passages] }));
      updated[chapter]!.passages.splice(at, 1);
      updated[target]!.passages.splice(destination, 0, slot);
      setParts(updated);
      setEdit(undefined);
      focus(target, destination);
    }
    return (
      <div
        className="grid min-w-0 gap-3 rounded-lg border p-3"
        tabIndex={-1}
        ref={picker}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) finish();
        }}
      >
        {parts.length > 1 && at < parts[chapter]!.passages.length && (
          <ChoiceField
            wrap
            label={m.book_reader_chapter({}, o)}
            value={String(target)}
            items={parts.map(({ title }, i) => ({
              value: String(i),
              label: [m.cite_draft_chapter({ number: i + 1 }, o), line(title)].filter(Boolean).join(' · '),
            }))}
            onValueChange={(value) => setEdit({ ...draft, target: Number(value) })}
          />
        )}
        <ChoiceField
          wrap
          label={m.cite_draft_pool({}, o)}
          value={String(index)}
          items={pool.map((row, i) => ({
            value: String(i),
            label: (
              <span className="wrap-anywhere">
                #{i + 1} · <bdi>{passageLocation(row) || m.cite_inline_whole({}, o)}</bdi> ·{' '}
                <bdi>{sourceName(row)}</bdi>
              </span>
            ),
          }))}
          onValueChange={(value) =>
            setEdit({ ...draft, index: Number(value), location: pool[Number(value)]!.location })
          }
        />
        <LocationField
          locale={locale}
          location={location}
          onChange={(value) => setEdit({ ...draft, location: value })}
          onEnter={save}
        />
        <p className="text-sm text-muted-foreground">{m.cite_draft_one({}, o)}</p>
        {full && <p role="alert">{m.cite_full({ limit: maxCitations }, o)}</p>}
        <div className="flex flex-wrap gap-2">
          <Button className="ui-control" disabled={full || !validLocation(location)} onClick={save}>
            {m.book_count_save({}, o)}
          </Button>
          <Button className="ui-control" variant="ghost" onClick={finish}>
            {m.action_cancel({}, o)}
          </Button>
        </div>
      </div>
    );
  }
  return (
    <div className="grid min-w-0 gap-5" ref={panel}>
      <div className="space-y-2">
        <h2 ref={heading} tabIndex={-1} className="scroll-mt-24 text-xl font-semibold outline-none">
          {m.cite_draft_order({}, o)}
        </h2>
        <p className="max-w-3xl text-muted-foreground">{m.cite_draft_hint({}, o)}</p>
        <Button
          variant="link"
          className="ui-control lg:hidden"
          disabled={editing}
          onClick={() => review.current?.focus()}
        >
          {m.library_selection_review({}, o)}
        </Button>
      </div>
      <div className="grid min-w-0 items-start gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          {parts.map(({ title, passages }, i) => {
            const label = m.cite_draft_chapter({ number: i + 1 }, o);
            const offset = parts.slice(0, i).reduce((n, p) => n + p.passages.length, 0);
            return (
              <section key={i} className="grid min-w-0 gap-2 border-t pt-3" aria-label={label}>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="me-auto font-semibold">{label}</h3>
                  <OrderActions
                    locale={locale}
                    index={i}
                    length={parts.length}
                    label={label}
                    locked={editing}
                    removable={parts.length > 1}
                    move={(from, to) => {
                      setParts(moved(parts, from, to));
                      focus(to);
                    }}
                    remove={() => {
                      setParts(parts.filter((_, j) => i !== j));
                      focus(Math.min(i, parts.length - 2));
                    }}
                  />
                </div>
                <Input
                  aria-label={label + ' · ' + m.cite_draft_title({}, o)}
                  placeholder={m.cite_draft_title({}, o)}
                  dir="auto"
                  autoComplete="off"
                  value={title}
                  disabled={editing}
                  maxLength={titleLimit}
                  onChange={(event) => changeChapter(i, { title: event.currentTarget.value })}
                />
                <ol className="divide-y">
                  {passages.map((position, j) => {
                    const row = pool[position - 1]!;
                    const marker = after[offset + j]!.text;
                    const name = label + ' · #' + (j + 1);
                    return (
                      <li key={j} className="py-2">
                        {edit?.chapter === i && edit.at === j ? (
                          passageEditor(edit)
                        ) : (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <div className="min-w-0 flex-[1_1_14rem]">
                              <bdi dir="ltr" className="font-medium whitespace-pre-wrap tabular-nums">
                                {marker}
                              </bdi>
                              <p className="text-sm text-muted-foreground">
                                <bdi>{sourceName(row)}</bdi>
                              </p>
                              {row.review && (
                                <p className="text-sm font-medium">
                                  {row.source ? m.cite_changed({}, o) : m.cite_unavailable({}, o)}
                                </p>
                              )}
                            </div>
                            <div className="ms-auto flex flex-wrap items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="ui-control-sm"
                                disabled={editing}
                                onClick={() => start(i, j)}
                              >
                                {m.library_collection_edit({}, o)}
                                <span className="sr-only"> {name}</span>
                              </Button>
                              <OrderActions
                                locale={locale}
                                label={name}
                                index={j}
                                length={passages.length}
                                locked={editing}
                                move={(from, to) => {
                                  changeChapter(i, { passages: moved(passages, from, to) });
                                  focus(i, to);
                                }}
                                remove={() => {
                                  changeChapter(i, { passages: passages.filter((_, k) => k !== j) });
                                  focus(i, j);
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ol>
                {edit?.chapter === i && edit.at === passages.length ? (
                  passageEditor(edit)
                ) : (
                  <Button
                    data-add
                    variant="outline"
                    className="ui-control w-fit"
                    disabled={editing || after.length >= useLimit}
                    onClick={() => start(i, passages.length)}
                  >
                    <Plus aria-hidden />
                    {m.cite_add({}, o)}
                    <span className="sr-only"> · {label}</span>
                  </Button>
                )}
              </section>
            );
          })}
          <Button
            className="ui-control"
            variant="outline"
            disabled={editing || parts.length >= chapterLimit}
            onClick={() => {
              setParts([...parts, { title: '', passages: [] }]);
              focus(parts.length);
            }}
          >
            <Plus aria-hidden />
            {m.cite_draft_add({}, o)} ({parts.length}/{chapterLimit})
          </Button>
        </div>
        <aside className="grid min-w-0 gap-3 border-t pt-4 lg:sticky lg:top-24 lg:border-s lg:border-t-0 lg:ps-6 lg:pt-0">
          <h3 ref={review} tabIndex={-1} className="scroll-mt-24 text-lg font-semibold">
            {m.cite_inline_list({ count: next.size }, o)}
          </h3>
          <p role="status" className="text-sm text-muted-foreground">
            {m.cite_draft_uses({ count: after.length }, o)} / {useLimit} · {m.collection_review_before({}, o)} →{' '}
            {m.collection_review_after({}, o)}
          </p>
          <ul className="max-h-[38dvh] divide-y overflow-y-auto border-y">
            {ids.map((id) => {
              const from = previous.get(id);
              const to = next.get(id);
              return (
                <li key={id} className="space-y-1 py-2 text-sm">
                  <p className="font-semibold tabular-nums">
                    {from !== to && (
                      <span className="font-normal text-muted-foreground">{from ? '[' + from + ']' : unused} → </span>
                    )}
                    {to ? '[' + to + ']' : unused}
                  </p>
                  <bdi>{sourceName(pool.find((row) => row.id === id)!)}</bdi>
                </li>
              );
            })}
          </ul>
          <p className="text-sm text-muted-foreground">{m.cite_inline_refresh({}, o)}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              className="ui-control"
              disabled={editing || !after.length || parts.some((part) => !part.title.isWellFormed())}
              onClick={() =>
                apply(
                  pool,
                  parts.map((part) => ({ ...part, title: line(part.title) })),
                )
              }
            >
              {m.cite_draft_apply({}, o)}
            </Button>
            <Button className="ui-control" variant="outline" disabled={editing} onClick={cancel}>
              {m.action_cancel({}, o)}
            </Button>
          </div>
          {chapters && (
            <Button className="ui-control w-fit" variant="link" disabled={editing} onClick={() => apply(pool)}>
              {m.cite_draft_reset({}, o)}
            </Button>
          )}
        </aside>
      </div>
    </div>
  );
}
