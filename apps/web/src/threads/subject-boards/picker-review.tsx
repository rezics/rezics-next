import { Cover } from '@rezics/ui/cover';
import { EntityPicker, type EntityPickerSubject } from '@rezics/ui/entity-picker';
import { NativeCheckbox } from '@rezics/ui/native-checkbox';
import { Button } from '@rezics/ui/shadcn/button';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import { m } from '../../paraglide/messages.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageTrail } from '../../search/visited-pages';
import { searchSubjectChoices } from '../../subject/choice-search';
import { confirmSource, readSourcePage, SourceChanged, type ImportSource, type SourceEntry } from './picker-source';

type Page = Awaited<ReturnType<typeof readSourcePage>> & { trail: PageTrail };

function inOrder(a: SourceEntry, b: SourceEntry) {
  return a.evidence.page - b.evidence.page || a.position - b.position;
}

export function ImportPicker({
  source,
  remaining,
  back,
  onAdd,
}: {
  source: ImportSource;
  remaining: number;
  back: () => void;
  onAdd: (ids: string[]) => void;
}) {
  const [page, setPage] = useState<Page>();
  const [selected, select] = useState<SourceEntry[]>([]);
  const [extra, setExtra] = useState<EntityPickerSubject[]>([]);
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const heading = useRef<HTMLParagraphElement>(null);
  const list = useRef<HTMLUListElement>(null);

  async function run(action: (signal: AbortSignal) => Promise<void>) {
    request.current?.abort();
    const ctrl = new AbortController();
    request.current = ctrl;
    setBusy(true);
    try {
      await action(ctrl.signal);
    } catch (cause) {
      if (ctrl.signal.aborted) return;
      setPage(undefined);
      select([]);
      setExtra([]);
      setReview(false);
      setError(cause instanceof SourceChanged ? m.rank_import_changed() : m.board_preview_import_failed());
    } finally {
      if (!ctrl.signal.aborted) setBusy(false);
    }
  }
  function load(cursor: string | undefined, trail: PageTrail) {
    void run(async (signal) => {
      const next = await readSourcePage(source, cursor, trail.page ?? 1, selected, signal);
      if (signal.aborted) return;
      setPage({ ...next, trail });
      // Preserve quick import only when the entire source fits on this one page.
      if (!page && !next.next && !next.partial && next.rows.length <= remaining) select(next.rows);
    });
  }
  useLayoutEffect(() => {
    load(undefined, startTrail(undefined));
    return () => request.current?.abort();
  }, []);
  useLayoutEffect(() => {
    heading.current?.focus();
    if (list.current) list.current.scrollTop = 0;
  }, [page, review, error]);

  const title =
    page?.title ||
    (source.kind === 'characters'
      ? m.character_person_characters()
      : source.kind === 'collection'
        ? m.bulk_operation_collection()
        : m.rank_import_links());
  const count = selected.length + extra.length;
  const checked = new Set(selected.map((row) => row.key));
  const rows = review ? selected : page?.rows ?? [];
  const available = rows.filter((row) => !checked.has(row.key));
  const peers = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.preview.title, row.preview.typeLabel],
  );

  function confirm() {
    if (busy || !count || count > remaining) return;
    void run(async (signal) => {
      await confirmSource(source, selected, signal);
      if (!signal.aborted) onAdd([...selected, ...extra].map((row) => row.id));
    });
  }

  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <Button type="button" className="ui-control-sm shrink-0" variant="ghost" onClick={back}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {m.board_preview_source()}
        </Button>
        <p ref={heading} tabIndex={-1} className="min-w-0 font-medium wrap-anywhere outline-none" dir="auto">
          {title}
        </p>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {page ? (
        <>
          <p className="text-sm text-muted-foreground">{m.rank_import_help({ count: remaining })}</p>
          <div className="flex flex-wrap items-center justify-between gap-1">
            {!review ? (
              <VisitedPageNavigation
                section={title}
                current={page.cursor}
                offered={page.next}
                trail={page.trail}
                busy={busy}
                onSelect={(cursor, move) => load(cursor, advanceTrail(page.trail, page.cursor, cursor, move))}
              />
            ) : (
              <p className="font-medium">{m.board_layout_selected({ count })}</p>
            )}
            {!review && available.length > 0 && available.length <= remaining - count ? (
              <Button
                type="button"
                className="ui-control-sm"
                variant="ghost"
                disabled={busy}
                onClick={() => select([...selected, ...available].sort(inOrder))}
              >
                {m.rank_import_page()}
              </Button>
            ) : count ? (
              <Button
                type="button"
                className="ui-control-sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  select([]);
                  setExtra([]);
                  setReview(false);
                }}
              >
                {m.board_layout_clear()}
              </Button>
            ) : null}
          </div>
          {!review && (page.partial || !rows.length) ? (
            <p role="status" className="text-sm text-muted-foreground">
              {rows.length ? m.rank_import_partial() : m.rank_import_empty()}
            </p>
          ) : null}
          <ul ref={list} className="max-h-[43dvh] min-w-0 divide-y overflow-y-auto overscroll-contain">
            {rows.map((entry) => {
              const { id, key, evidence, preview, position } = entry;
              const included = checked.has(key);
              const disabled = busy || (!included && count >= remaining);
              const matches = peers.get(id);
              return (
                <li key={key}>
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 px-1 py-2 has-disabled:cursor-default has-checked:bg-muted/60">
                    <NativeCheckbox
                      checked={included}
                      disabled={disabled}
                      onChange={() => {
                        if (included) {
                          select(selected.filter((row) => row.key !== key));
                          if (review) {
                            if (count === 1) setReview(false);
                            else heading.current?.focus();
                          }
                        } else if (count < remaining) select([...selected, entry].sort(inOrder));
                      }}
                    />
                    <span className="shrink-0 text-sm text-muted-foreground tabular-nums">
                      <span className="sr-only">{m.board_layout_item({ number: position })}</span>
                      <span aria-hidden>#{position}</span>
                    </span>
                    {preview.cover ? (
                      <Cover
                        subject={{ id, title: preview.title, types: preview.types }}
                        cover={preview.cover}
                        size="xs"
                        maxBlockSize={44}
                        src={coverSrc}
                        decorative
                      />
                    ) : null}
                    <span className="min-w-0 text-sm wrap-anywhere">
                      <bdi className="block font-medium">{preview.title}</bdi>
                      <span className="text-muted-foreground">
                        {review ? m.library_window_number({ page: evidence.page }) : null}
                        {review && preview.typeLabel ? ' · ' : null}
                        {preview.typeLabel}
                        {matches ? <bdi className="ms-2">{shortenIdentifier(id, matches)}</bdi> : null}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          {review && (count < remaining || extra.length > 0) ? (
            <EntityPicker
              multiple
              disabled={busy}
              search={searchSubjectChoices}
              value={extra}
              onValueChange={setExtra}
              src={coverSrc}
              label={m.search_label()}
              placeholder={m.board_preview_search()}
            />
          ) : null}
        </>
      ) : null}
      {count > remaining ? <p role="alert">{m.rank_import_limit({ count: remaining })}</p> : null}
      {busy ? <p role="status">{m.candidate_loading()}</p> : null}
      {page ? (
        <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t bg-popover pt-2">
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            disabled={busy || (!review && !count)}
            onClick={() => setReview(!review)}
          >
            {review ? m.rank_challenge_back() : m.rank_import_show({ count })}
          </Button>
          <Button
            type="button"
            className="ui-control"
            disabled={busy || !count || count > remaining}
            onClick={confirm}
          >
            {count === 1 ? m.rank_import_one() : m.board_preview_add({ count })}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
