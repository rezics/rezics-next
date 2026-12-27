import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Link2, Search } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CopyLink } from '../../media/copy-link';
import { reviewNotebookPassage } from './publications';
import type { Source } from '../research/evidence';
import { m } from '../../paraglide/messages.js';
import { CataloguePageNavigation } from '../../search/catalogue-page-navigation';
import type { blockCitationOptions } from '../block-citation-options';
import { KnowledgeCitation } from '../page';
import { PassagePreview } from '../passage-preview';
import { knowledgeCitationHref, type KnowledgePublicDocument, type KnowledgeReadRequest } from '../public-read';
import { knowledgeControl } from '../workspace';

type Passages = ReturnType<typeof blockCitationOptions>;
const size = 8;

function PassageList({ choices, selected, jump }: { choices: Passages; selected: number; jump: (id: string) => void }) {
  const [filter, setFilter] = useState('');
  const [headings, setHeadings] = useState(false);
  const [page, setPage] = useState(() => Math.floor(Math.max(0, selected) / size) + 1);
  const repeated = useMemo(() => {
    const seen = new Set<string>();
    const duplicates = new Set<string>();
    for (const { label } of choices) {
      if (seen.has(label)) duplicates.add(label);
      seen.add(label);
    }
    return duplicates;
  }, [choices]);
  const matches = useMemo(() => {
    const query = filter.trim().toLocaleLowerCase();
    return choices.flatMap((item, index) =>
      (!headings || item.heading) && (!query || item.text.toLocaleLowerCase().includes(query)) ? [index] : [],
    );
  }, [choices, filter, headings]);
  if (!choices.length) return <p role="status">{m.knowledge_block_citation_empty()}</p>;
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-2">
        <Input
          type="search"
          className="ui-touch-target min-w-0 flex-1 basis-40"
          maxLength={128}
          autoComplete="off"
          placeholder={m.knowledge_backlinks_filter()}
          aria-label={m.knowledge_backlinks_filter()}
          value={filter}
          onChange={(event) => {
            setFilter(event.target.value);
            setPage(1);
          }}
        />
        {choices.some((item) => item.heading) && (
          <Button
            type="button"
            variant={headings ? 'default' : 'outline'}
            aria-pressed={headings}
            className={knowledgeControl}
            onClick={() => {
              setHeadings(!headings);
              setPage(1);
            }}
          >
            {m.knowledge_series_headings()}
          </Button>
        )}
      </div>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(matches.length / size)}
        labels={{
          navigation: m.arc_reader_pages(),
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (value) => m.library_window_number({ page: value }),
        }}
        onPageChange={setPage}
      />
      {!matches.length && <p role="status">{m.knowledge_backlinks_none()}</p>}
      <ol className="divide-y divide-border">
        {matches.slice((page - 1) * size, page * size).map((index) => {
          const item = choices[index]!;
          // A repeated heading introduces the next passage. A repeated observation follows its context.
          const neighbor = item.heading || !index ? index + 1 : index - 1;
          const context = repeated.has(item.label) && choices[neighbor];
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-current={index === selected ? 'location' : undefined}
                className="flex min-h-11 w-full cursor-pointer items-baseline gap-3 rounded-sm px-2 py-2 text-start text-sm leading-relaxed hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring aria-[current=location]:bg-accent"
                onClick={() => jump(item.id)}
              >
                <span className="min-w-6 text-end text-muted-foreground tabular-nums">{index + 1}.</span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <bdi className={item.heading ? 'font-semibold' : ''}>{item.label}</bdi>
                  {context && (
                    <span className="block text-xs leading-relaxed text-muted-foreground">
                      {neighbor + 1}. <bdi>{context.label}</bdi>
                    </span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function PassageNavigation({
  note,
  locale,
  selected,
  block,
  order,
  index,
  onRetire,
  collect,
  jump,
}: {
  note: KnowledgePublicDocument;
  locale: string;
  selected: number;
  block: string | undefined;
  order: readonly { request: KnowledgeReadRequest }[] | null;
  index: number;
  onRetire: (source: Source) => void;
  collect: () => Passages;
  jump: (id: string) => void;
}) {
  const opener = useRef<HTMLElement | null>(null);
  const pending = useRef<string | null>(null);
  const [withOrder, setWithOrder] = useState(false);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{ choices: Passages; citation: boolean } | null>(null);
  function show(trigger: HTMLElement, citation: boolean) {
    // Read visible blocks before the dialog makes the document inert.
    opener.current = trigger;
    pending.current = null;
    setWithOrder(false);
    setDialog({ choices: collect(), citation });
    setOpen(true);
  }
  const item = dialog?.citation ? dialog.choices.find((item) => item.id === block) : undefined;
  const neighbor =
    item && dialog && dialog.choices.some((other) => other.id !== item.id && other.label === item.label)
      ? dialog.choices[item.heading || !selected ? selected + 1 : selected - 1]
      : null;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className={knowledgeControl}
        onClick={(event) => show(event.currentTarget, false)}
        title={m.knowledge_backlinks_filter()}
      >
        <Search aria-hidden />
        <span className={selected >= 0 ? 'sr-only sm:not-sr-only' : undefined}>{m.knowledge_backlinks_filter()}</span>
      </Button>
      {selected >= 0 && (
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          onClick={(event) => show(event.currentTarget, true)}
        >
          <Link2 aria-hidden />
          {m.knowledge_series_passage({ position: selected + 1 })}
        </Button>
      )}
      <ResponsiveDialog
        open={open}
        onOpenChange={setOpen}
        onOpenChangeComplete={(visible) => {
          if (visible) return;
          const id = pending.current;
          pending.current = null;
          setDialog(null);
          if (id) jump(id);
        }}
        title={item ? m.knowledge_series_passage({ position: selected + 1 }) : m.knowledge_block_citation_choose()}
        description={<bdi>{note.title}</bdi>}
        closeLabel={m.editor_workbench_close()}
        finalFocus={() => opener.current ?? false}
      >
        {item ? (
          <div className="min-w-0 space-y-4 [&_a]:min-h-11">
            <div className="space-y-1">
              {neighbor && (
                <p className="text-sm text-muted-foreground">
                  <bdi>{neighbor.label}</bdi>
                </p>
              )}
              <PassagePreview text={item.text} />
            </div>
            {!withOrder && (
              <>
                <p className="text-sm text-muted-foreground">{m.knowledge_series_note_only()}</p>
                <KnowledgeCitation block href={knowledgeCitationHref(locale, note, item.id)} />
              </>
            )}
            {order && (
              <div className="space-y-3 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  className={knowledgeControl}
                  aria-expanded={withOrder}
                  onClick={() => setWithOrder(!withOrder)}
                >
                  {withOrder ? m.knowledge_series_single() : m.knowledge_series_include()}
                </Button>
                {open && withOrder && (
                  <ReviewOrder order={order} index={index} note={note} block={item.id} onRetire={onRetire} />
                )}
              </div>
            )}
          </div>
        ) : dialog ? (
          <PassageList
            choices={dialog.choices}
            selected={selected}
            jump={(id) => {
              pending.current = id;
              setOpen(false);
            }}
          />
        ) : null}
      </ResponsiveDialog>
    </>
  );
}

function ReviewOrder({
  order,
  index,
  note,
  block,
  onRetire,
}: {
  order: readonly { request: KnowledgeReadRequest }[];
  index: number;
  note: KnowledgePublicDocument;
  block: string;
  onRetire: (source: Source) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Awaited<ReturnType<typeof reviewNotebookPassage>> | null>(null);
  useLayoutEffect(() => {
    let active = true;
    queueMicrotask(async () => {
      if (!active) return;
      const next = await reviewNotebookPassage(
        order.map((entry) => entry.request),
        index,
        note,
        block,
        () => active,
      );
      if (!active) return;
      if (next?.state === 'retired') onRetire(next.source);
      else setResult(next);
    });
    return () => {
      active = false;
    };
  }, [attempt, order, index, note, block, onRetire]);

  if (result === null) return <p role="status">{m.knowledge_publication_preview_loading()}</p>;
  if (result?.state !== 'review') return <p role="alert">{m.research_broken()}</p>;
  const peers = result.rows.map((row) => row.request.revisionId!);
  return (
    <>
      <p className="text-sm leading-relaxed" role="status">
        {result.href
          ? m.knowledge_series_scope({ current: index + 1, count: order.length })
          : m.knowledge_series_position({ current: index + 1, count: order.length })}
      </p>
      <ol className="space-y-1 text-sm">
        {result.rows.map(({ summary, request, failure }, position) => (
          <li
            key={request.documentId}
            aria-current={position === index ? 'location' : undefined}
            className="flex items-baseline gap-2 rounded-md px-2 py-1.5 aria-[current=location]:bg-accent aria-[current=location]:font-semibold"
          >
            <span className="shrink-0 tabular-nums">{position + 1}.</span>
            {summary ? (
              <span className="min-w-0 [overflow-wrap:anywhere]">
                <bdi>{summary.title}</bdi>{' '}
                <bdi dir="ltr" className="font-mono text-xs text-muted-foreground">
                  {shortenIdentifier(request.revisionId!, peers)}
                </bdi>
              </span>
            ) : (
              <span>{failure === 'missing' ? m.knowledge_series_missing() : m.knowledge_unavailable()}</span>
            )}
          </li>
        ))}
      </ol>
      {result.href ? (
        <CopyLink key={result.href} href={result.href} label={m.knowledge_series_copy_position()} />
      ) : (
        <Button
          type="button"
          variant="outline"
          className={knowledgeControl}
          onClick={() => {
            setResult(null);
            setAttempt(attempt + 1);
          }}
        >
          {m.content_edition_retry()}
        </Button>
      )}
    </>
  );
}
