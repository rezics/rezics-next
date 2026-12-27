import type { SubjectBoard } from '@rezics/document';
import { Menu } from '@rezics/ui/menu';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@rezics/ui/shadcn/table';
import { ArrowDownIcon, ArrowUpIcon, ChevronDownIcon, Columns2Icon } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  comparisonKey,
  comparisonRows,
  useComparisonVisit,
  type ComparisonEntry,
  type ComparisonVisit,
} from './compare-scope';
import { destinationName } from './layout-labels';
import { Preview } from './preview';
import { usePreviews } from './preview-scope';

export { ComparisonScope } from './compare-scope';

type CompareProps = {
  board: SubjectBoard;
  postId: string;
  occurrenceId?: string | undefined;
  author?: string | undefined;
};

const action = 'ui-control-sm';
const cell = 'px-1.5 py-2 text-start whitespace-normal wrap-anywhere sm:px-3';
const serverRevision = () => 0;

export function BoardCompare(props: CompareProps) {
  const visit = useComparisonVisit();
  return visit && props.board.items.length ? <CompareAction {...props} visit={visit} /> : null;
}

function CompareAction({ board, postId, occurrenceId, author, visit }: CompareProps & { visit: ComparisonVisit }) {
  const id = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const source = useMemo<ComparisonEntry>(
    () => ({
      board,
      author,
      group: comparisonKey(board),
      key: JSON.stringify([postId, occurrenceId ?? id]),
    }),
    [board, postId, occurrenceId, author, id],
  );
  const subscribe = useCallback((listener: () => void) => visit.subscribe(source.group, listener), [visit, source]);
  useSyncExternalStore(subscribe, () => visit.revision(source.group), serverRevision);
  useLayoutEffect(() => visit.register(source), [source, visit]);
  const [selection, setSelection] = useState<{
    visit: ComparisonVisit;
    source: ComparisonEntry;
    peer: ComparisonEntry;
    open: boolean;
  } | null>(null);
  const choices = selection?.visit === visit && selection.source === source ? visit.choices(source) : [];
  const selected = selection && choices.includes(selection.peer) ? selection : null;
  useLayoutEffect(() => {
    if (selection && !selected) setSelection(null);
  }, [selection, selected]);

  if (!visit.hasPeers(source)) return null;
  const choose = (peer: ComparisonEntry) => {
    if (peer !== source && visit.choices(source).includes(peer)) setSelection({ visit, source, peer, open: true });
  };
  const open = () => {
    const peer = visit.choices(source).find((entry) => entry !== source);
    if (peer) choose(peer);
  };
  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="ghost"
        className={action}
        ref={opener}
        aria-haspopup="dialog"
        onClick={open}
      >
        <Columns2Icon aria-hidden="true" />
        {m.board_compare_action()}
      </Button>
      {selected ? (
        <ResponsiveDialog
          open={selected.open}
          title={m.board_compare_title()}
          description={m.board_compare_scope()}
          closeLabel={m.post_sections_close()}
          className="sm:max-w-3xl"
          finalFocus={() => opener.current ?? false}
          onOpenChange={(open) => setSelection((current) => (current === selected ? { ...selected, open } : current))}
          onOpenChangeComplete={(open) => {
            if (!open) setSelection((current) => (current === selected ? null : current));
          }}
        >
          {selected.open ? <Comparison choices={choices} source={source} peer={selected.peer} choose={choose} /> : null}
        </ResponsiveDialog>
      ) : null}
    </>
  );
}

function entryName(entry: ComparisonEntry) {
  return [entry.author?.trim(), entry.board.title.trim()].filter(Boolean).join(' · ');
}

export function Movement({ delta }: { delta: number | null }) {
  if (!delta) return <span className="block text-xs font-medium">{m.board_compare_changed()}</span>;
  const Icon = delta > 0 ? ArrowUpIcon : ArrowDownIcon;
  return (
    <span className="flex items-center gap-0.5 text-xs font-medium tabular-nums">
      <Icon className="size-3" aria-hidden="true" />
      {delta > 0 ? m.board_compare_up({ count: delta }) : m.board_compare_down({ count: -delta })}
    </span>
  );
}

export function DraftComparison({ original, draft }: { original: SubjectBoard; draft: SubjectBoard }) {
  const source = useMemo(() => ({ board: original, key: 'original' }), [original]);
  const peer = useMemo(() => ({ board: draft, key: 'draft' }), [draft]);
  return <Comparison source={source} peer={peer} />;
}

function Comparison({
  choices,
  source,
  peer,
  choose,
}: {
  choices?: ComparisonEntry[];
  source: Pick<ComparisonEntry, 'board' | 'key'>;
  peer: Pick<ComparisonEntry, 'board' | 'key'>;
  choose?: (entry: ComparisonEntry) => void;
}) {
  const [query, setQuery] = useState('');
  const [different, setDifferent] = useState(false);
  const rows = useMemo(() => comparisonRows(source.board, peer.board), [source, peer]);
  const ids = useMemo(
    () => [...new Set(source.board.items.flatMap((item) => (item.subjectId ? [item.subjectId] : [])))],
    [source],
  );
  const batch = usePreviews(ids);
  const counts = new Map<string, number>();
  for (const entry of choices ?? []) counts.set(entryName(entry), (counts.get(entryName(entry)) ?? 0) + 1);
  const names = new Map(
    (choices ?? []).map((entry, index) => {
      const name = entryName(entry);
      const label = name
        ? counts.get(name) === 1
          ? name
          : `${name} (${index + 1})`
        : m.board_compare_board({ number: index + 1 });
      return [entry.key, label] as const;
    }),
  );
  const search = query.trim().normalize('NFKC').toLowerCase();
  const visible = rows.filter(({ first, second, changed }) => {
    if (different && !changed) return false;
    if (!search) return true;
    return [first.item.label, second.item.label, batch.get(first.item.subjectId)?.title].some((value) =>
      value?.normalize('NFKC').toLowerCase().includes(search),
    );
  });
  const failed = ids.some((id) => batch.error(id));
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      {choices && choose && choices.length > 2 ? (
        <Menu
          title={m.board_compare_with()}
          trigger={
            <Button type="button" variant="outline" className="ui-control justify-self-start">
              <span className="min-w-0">
                {m.board_compare_with()} · {names.get(peer.key)}
              </span>
              <ChevronDownIcon aria-hidden="true" />
            </Button>
          }
          entries={choices
            .filter((entry) => entry !== source)
            .map((entry) => ({
              type: 'item',
              current: entry === peer,
              onSelect: () => choose(entry),
              label: names.get(entry.key)!,
            }))}
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="search"
          aria-label={m.board_compare_search()}
          placeholder={m.board_compare_search()}
          className="min-w-28 flex-1"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="button"
          size="sm"
          variant={different ? 'secondary' : 'outline'}
          className={action}
          aria-pressed={different}
          onClick={() => setDifferent(!different)}
        >
          {m.board_compare_differences()}
        </Button>
      </div>
      {failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          {m.board_compare_unavailable()}
          <Button type="button" size="sm" variant="outline" className={action} onClick={() => batch.retry()}>
            {m.changes_retry()}
          </Button>
        </div>
      ) : null}
      <div role="status" className="text-sm text-muted-foreground tabular-nums">
        {m.board_compare_summary({
          changed: rows.filter((row) => row.changed).length,
          total: rows.length,
          shown: visible.length,
        })}
      </div>
      <div
        key={peer.key}
        role="region"
        aria-label={m.board_compare_title()}
        tabIndex={0}
        className="max-h-[50dvh] min-w-0 overflow-auto overscroll-contain focus-visible:ring-2 focus-visible:ring-ring [&>[data-slot=table-container]]:overflow-visible"
      >
        <Table className="table-fixed tabular-nums" aria-label={m.board_compare_title()}>
          <TableHeader className="sticky top-0 z-10 bg-background">
            <TableRow>
              <TableHead scope="col" className={`${cell} w-2/5`}>
                {m.board_compare_item()}
              </TableHead>
              <TableHead scope="col" className={cell}>
                {choices ? names.get(source.key) : m.board_rerank_original()}
              </TableHead>
              <TableHead scope="col" className={cell}>
                {choices ? names.get(peer.key) : m.board_rerank_yours()}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {visible.map(({ first, second, changed, movement }) => {
              const id = first.item.subjectId;
              const shared = first.item.label?.trim() === second.item.label?.trim();
              return (
                <TableRow key={first.item.key} className={changed ? 'bg-muted/40' : undefined}>
                  <TableHead scope="row" className={cell}>
                    {id ? (
                      <Preview
                        entry={{ subjectId: id }}
                        placement="table"
                        linked
                        record={batch.error(id) ? null : batch.get(id)}
                      />
                    ) : (
                      first.item.label
                    )}
                    {id && shared && first.item.label ? (
                      <span className="block text-xs text-muted-foreground">{first.item.label}</span>
                    ) : null}
                  </TableHead>
                  <TableCell className={cell}>
                    {first.rank ?? destinationName(source.board, first.item.cell)}
                    {!shared && first.item.label ? (
                      <span className="block text-xs text-muted-foreground">{first.item.label}</span>
                    ) : null}
                  </TableCell>
                  <TableCell className={cell}>
                    {second.rank ?? destinationName(peer.board, second.item.cell)}
                    {!shared && second.item.label ? (
                      <span className="block text-xs text-muted-foreground">{second.item.label}</span>
                    ) : null}
                    {changed ? <Movement delta={movement} /> : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
