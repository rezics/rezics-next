import { passageLocation } from './passage';
import { useEffect, useEffectEvent, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { LockKeyhole } from 'lucide-react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import type { Chapter } from './chapters';
import { outline, type OutlineBlock } from './outline';
import { outlineCopy } from './outline-copy';
import { checkRows, type ReadSource, type Row } from './project';

export type OutlineInput = {
  rows: Row[];
  chapters: Chapter[] | undefined;
  read: ReadSource;
  refresh: (rows: Row[]) => void;
  origin: string;
};
export type ReviewWindow = { until: number; signal: AbortSignal };
type Props = OutlineInput & {
  locale: Locale;
  busy: boolean;
  error: string;
  send: (blocks: OutlineBlock[], window: ReviewWindow) => Promise<void>;
  close: () => void;
};

export function OutlineReview({ rows, chapters, read, refresh, locale, origin, busy, error, send, close }: Props) {
  const o = { locale };
  const copy = outlineCopy[locale];
  const [title, rename] = useState(copy.title);
  const [notes, write] = useState<string[]>([]);
  const [locations, locate] = useState(true);
  const [authors, credit] = useState(true);
  const [headings, name] = useState(true);
  const [omitted, omit] = useState(new Set<string>());
  const [run, again] = useState(0);
  const [checked, accept] = useState<'expired' | 'failed' | ReviewWindow>();
  const check = useEffectEvent((signal: AbortSignal) => checkRows(rows, read, signal, chapters));
  useEffect(() => {
    const controller = new AbortController();
    let timer: number | undefined;
    function expire() {
      controller.abort();
      accept('expired');
    }
    accept(undefined);
    window.addEventListener('pagehide', expire);
    void check(controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        refresh(next);
        accept({ until: Date.now() + 120000, signal: controller.signal });
        timer = window.setTimeout(expire, 120000);
      })
      .catch(() => {
        if (!controller.signal.aborted) accept('failed');
      });
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', expire);
    };
  }, [run, refresh]);
  function include(keys: string[], selected: boolean) {
    const next = new Set(omitted);
    for (const key of keys) {
      if (selected) next.delete(key);
      else next.add(key);
    }
    omit(next);
  }
  const parts = chapters ?? [{ title: '', passages: rows.map((_, i) => i + 1) }];
  const groups = parts
    .map((part, i) => {
      const label = m.cite_draft_chapter({ number: i + 1 }, o);
      const heading = [label, part.title].filter(Boolean).join(' · ');
      const items = part.passages.map((slot, j) => ({ key: i + '-' + j, row: rows[slot - 1]! }));
      const chosen = items.filter(({ key }) => !omitted.has(key));
      return { i, label, heading, items, chosen };
    })
    .filter((group) => group.items.length);
  const sections = groups
    .filter((item) => item.chosen.length)
    .map(({ i, label, heading, chosen }) => ({
      heading: headings ? heading : label,
      note: notes[i] ?? '',
      rows: chosen.map((item) => item.row),
    }));
  const current = typeof checked === 'object';
  const bibliography = m.cite_bibliography({}, o);
  const preview =
    current && sections.length ? outline(sections, title, bibliography, locale, origin, locations, authors) : undefined;
  const ids = rows.map((row) => row.id);
  const available = groups.flatMap((group) => group.items);
  const selected = available.length - omitted.size;
  const review = sections.some((section) => section.rows.some((row) => row.review));
  return (
    <div className="grid min-w-0 gap-4 text-sm wrap-anywhere">
      <div className="grid min-w-0 items-start gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <fieldset disabled={busy} className="grid min-w-0 gap-3">
          <label className="grid gap-1 font-medium">
            {m.library_report_memo_title({}, o)}
            <Input
              dir="auto"
              value={title}
              autoComplete="off"
              maxLength={160}
              onChange={(event) => rename(event.currentTarget.value)}
            />
          </label>
          <div className="max-h-[35dvh] scroll-pt-12 divide-y overflow-y-auto border-y px-1">
            {groups.map(({ i, items, chosen, heading }) => (
              <section key={i} className="grid min-w-0 gap-1 py-2">
                <label className="ui-touch-target sticky top-0 z-10 flex cursor-pointer items-center gap-2 bg-background py-1 font-semibold">
                  <Checkbox
                    checked={chosen.length === items.length}
                    indeterminate={!!chosen.length && chosen.length < items.length}
                    disabled={busy}
                    onCheckedChange={(on) =>
                      include(
                        items.map((item) => item.key),
                        on,
                      )
                    }
                  />
                  <bdi>{heading}</bdi>
                </label>
                <NativeDisclosure
                  open={!chapters || items.some((item) => item.row.review)}
                  label={m.cite_draft_pool({}, o) + ' · ' + chosen.length + ' / ' + items.length}
                >
                  {items.map(({ key, row }) => {
                    const source = row.source;
                    const ambiguous = rows.some(
                      (other) => other.id !== row.id && other.source?.title === source?.title,
                    );
                    return (
                      <label key={key} className="flex cursor-pointer items-start gap-2 px-1 py-2">
                        <Checkbox
                          className="mt-1"
                          disabled={busy}
                          checked={!omitted.has(key)}
                          onCheckedChange={(on) => include([key], on)}
                        />
                        <span className="grid min-w-0 gap-1">
                          <bdi className="font-medium whitespace-pre-wrap">
                            {passageLocation(row) || m.cite_inline_whole({}, o)}
                          </bdi>
                          <bdi className="text-muted-foreground">
                            {[
                              source?.title,
                              source?.isbn && 'ISBN ' + source.isbn,
                              (!source || ambiguous) && shortenIdentifier(row.id, ids),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </bdi>
                          {row.review && <span>{source ? m.cite_changed({}, o) : m.cite_unavailable({}, o)}</span>}
                        </span>
                      </label>
                    );
                  })}
                </NativeDisclosure>
                {chosen.length > 0 && (
                  <label className="grid min-w-0 gap-1">
                    <span className="sr-only">
                      {heading} · {copy.note}
                    </span>
                    <Textarea
                      className="max-h-32 min-h-14"
                      dir="auto"
                      autoComplete="off"
                      placeholder={copy.note}
                      maxLength={2048}
                      value={notes[i] ?? ''}
                      onChange={(event) => {
                        const next = [...notes];
                        next[i] = event.currentTarget.value;
                        write(next);
                      }}
                    />
                  </label>
                )}
              </section>
            ))}
          </div>
          <div className="grid gap-1">
            {(
              [
                [parts.some((part) => part.title), copy.headings, headings, name],
                [available.some((item) => passageLocation(item.row)), copy.locations, locations, locate],
                [available.some((item) => item.row.authors), copy.authors, authors, credit],
              ] as const
            ).map(
              ([show, label, value, change]) =>
                show && (
                  <label key={label} className="ui-touch-target flex cursor-pointer items-center gap-2">
                    <Checkbox disabled={busy} checked={value} onCheckedChange={(on) => change(on)} />
                    {label}
                  </label>
                ),
            )}
          </div>
        </fieldset>
        <div className="grid min-w-0 gap-2">
          <h3 className="flex flex-wrap items-baseline justify-between gap-2 font-medium">
            {m.editor_preferences_preview({}, o)}
            <span role="status" className="font-normal text-muted-foreground">
              {preview
                ? m.cite_csl_summary({ sources: preview.sources, citations: preview.citations }, o)
                : m.conversation_import_selected({ count: String(selected), total: String(available.length) }, o)}
            </span>
          </h3>
          {checked === undefined ? (
            <p role="status">{m.cite_checking({}, o)}</p>
          ) : !current ? (
            <div className="grid justify-items-start gap-2">
              <p role="alert">{checked === 'expired' ? copy.expired : m.cite_unavailable({}, o)}</p>
              <Button variant="outline" type="button" disabled={busy} onClick={() => again(run + 1)}>
                {m.changes_retry({}, o)}
              </Button>
            </div>
          ) : preview ? (
            <>
              <div
                tabIndex={0}
                role="region"
                aria-label={m.editor_preferences_preview({}, o)}
                className="max-h-[53dvh] min-w-0 overflow-y-auto rounded-xl border bg-muted/30 p-4 whitespace-pre-wrap"
              >
                {preview.blocks.map(({ text, level }, i) =>
                  level === 2 ? (
                    <h4 key={i} className="text-lg font-semibold">
                      <bdi>{text}</bdi>
                    </h4>
                  ) : level === 3 ? (
                    <h5 key={i} className="mt-4 mb-1 font-semibold">
                      <bdi>{text}</bdi>
                    </h5>
                  ) : (
                    <p key={i} className="min-h-4">
                      <bdi>{text}</bdi>
                    </p>
                  ),
                )}
              </div>
              {preview.shortened && <p role="status">{m.subject_citation_short({}, o)}</p>}
            </>
          ) : (
            selected > 0 && (
              <p role="alert">
                {preview === null
                  ? copy.large
                  : review
                    ? m.library_report_memo_unavailable({}, o)
                    : m.subject_citation_unavailable({}, o)}
              </p>
            )
          )}
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-3">
        <Button type="button" className="ui-control" variant="outline" disabled={busy} onClick={close}>
          {m.action_cancel({}, o)}
        </Button>
        <Button
          type="button"
          className="ui-control"
          disabled={busy || !preview || !title.trim()}
          onClick={() => {
            if (preview && typeof checked === 'object') void send(preview.blocks, checked);
          }}
        >
          <LockKeyhole aria-hidden />
          {m.library_report_memo_save({}, o)}
        </Button>
      </div>
    </div>
  );
}
