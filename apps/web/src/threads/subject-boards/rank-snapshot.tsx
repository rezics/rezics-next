import type { BoardItem, SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { ChallengeComparison, position } from './challenge-comparison';
import { challengeFormat, copyNumbers, occurrence, standings } from './challenge-model';
import { boardNames } from './editor-input';
import { SavedBoardChoices, type SnapshotChoice } from './rank-files';
import { RankLibrary } from './rank-sync';
import { libraryCopy } from './rank-library-copy';
import { readSavedBoard } from './rank-storage';

type Props = {
  board: SubjectBoard;
  initial: SnapshotChoice | undefined;
  name: (item: BoardItem) => string;
  correct: (next: SubjectBoard) => void;
  undo: (() => void) | undefined;
};

export function SnapshotComparison({ initial, ...comparison }: Props) {
  const library = useContext(RankLibrary);
  const [choice, choose] = useState(initial);
  const [confirmed, confirm] = useState(false);
  const prompt = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (!confirmed) prompt.current?.focus();
  }, [choice, confirmed]);
  if (!choice)
    return (
      <>
        <p ref={prompt} tabIndex={-1} className="outline-none">
          {library ? m.rank_snapshot_saved() : m.rank_device_help()}
        </p>
        <SavedBoardChoices onCompare={choose} />
      </>
    );
  const { row, reference } = choice;
  const saved = row.board;
  const when = new Date(row.updated).toLocaleString(getLocale(), { dateStyle: 'medium', timeStyle: 'medium' });
  const label = [
    ...(library ? [row.owner ? libraryCopy().mine : libraryCopy().browser] : []),
    saved.title.trim() || boardNames()[saved.kind],
    when,
    reference,
  ].join(' · ');
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p ref={prompt} tabIndex={-1} className="min-w-0 flex-1 basis-48 outline-none">
          {confirmed ? m.rank_snapshot_fixed() : <bdi className="font-medium">{label}</bdi>}
        </p>
        <Button
          type="button"
          className="ui-control-sm"
          variant="outline"
          onClick={() => {
            choose(undefined);
            confirm(false);
          }}
        >
          {m.rank_snapshot_another()}
        </Button>
      </div>
      {confirmed ? (
        <ChallengeComparison {...comparison} other={saved} earlier saved filename={label} />
      ) : (
        <SnapshotReview
          choice={choice}
          current={comparison.board}
          name={comparison.name}
          accept={() => confirm(true)}
        />
      )}
    </>
  );
}

function SnapshotReview({
  choice: { row },
  current,
  name,
  accept,
}: {
  choice: SnapshotChoice;
  current: SubjectBoard;
  name: Props['name'];
  accept: () => void;
}) {
  const account = useContext(RankLibrary)?.account;
  const [busy, setBusy] = useState(false);
  const [failure, fail] = useState('');
  const button = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    if (failure) alert.current?.focus();
  }, [failure]);
  const saved = row.board;
  const entries = new Map(current.items.map((item) => [occurrence(item), item]));
  const copies = copyNumbers(current);
  const issue = !challengeFormat(saved)
    ? m.rank_challenge_format()
    : !saved.items.some((item) => entries.has(occurrence(item)))
      ? m.rank_snapshot_unrelated()
      : '';
  async function compare() {
    const trigger = button.current;
    if (!trigger || busy || issue) return;
    // A different selection, dismissed dialog or retired workspace invalidates the pending read.
    const active = () => trigger.isConnected && button.current === trigger;
    setBusy(true);
    const fresh =
      row.owner && row.owner !== account?.owner
        ? null
        : await readSavedBoard(row.id, active, row.owner ? account : undefined).catch(() => null);
    if (!active()) return;
    if (!fresh || fresh.id !== row.id || fresh.version !== row.version) {
      fail(fresh ? m.rank_snapshot_changed() : m.rank_snapshot_unavailable());
      setBusy(false);
      return;
    }
    accept();
  }
  return (
    <>
      <p>
        {boardNames()[saved.kind]} · {m.rank_count({ count: saved.items.length })}
      </p>
      {issue ? (
        <p role="alert">{issue}</p>
      ) : (
        <>
          <p className="text-muted-foreground">{m.rank_snapshot_help()}</p>
          <ol
            aria-label={m.rank_snapshot_saved()}
            tabIndex={0}
            className="max-h-[38dvh] divide-y overflow-auto overscroll-contain border-y focus-visible:ring-2 focus-visible:ring-ring"
          >
            {standings(saved).map((entry) => {
              const local = entries.get(occurrence(entry.item));
              return (
                <li key={entry.item.key} className="flex min-h-10 items-center justify-between gap-3 px-1 py-2">
                  <span className="min-w-0">
                    <bdi>{local ? name(local) : entry.item.label}</bdi>
                    {local?.note && copies.has(local.key) ? (
                      <span className="block text-xs text-muted-foreground">
                        {m.board_rerank_yours()} · <bdi>{local.note}</bdi>
                      </span>
                    ) : null}
                    {!local && entry.item.subjectId ? (
                      <bdi className="block text-xs text-muted-foreground">{entry.item.subjectId}</bdi>
                    ) : null}
                  </span>
                  <span className="max-w-[42%] shrink-0 text-end tabular-nums">{position(saved, entry)}</span>
                </li>
              );
            })}
          </ol>
          {failure ? (
            <p ref={alert} role="alert" tabIndex={-1}>
              {failure}
            </p>
          ) : (
            <Button
              ref={button}
              type="button"
              className="ui-control justify-self-end"
              disabled={busy}
              onClick={() => void compare()}
            >
              {busy ? m.candidate_loading() : m.board_compare_action()}
            </Button>
          )}
        </>
      )}
    </>
  );
}
