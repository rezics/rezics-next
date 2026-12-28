import type { BoardItem } from '@rezics/document';
import { Menu } from '@rezics/ui/menu';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Ellipsis, RefreshCw, Trash2, Upload } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';
import { challengeFormat } from './challenge-model';
import { boardNames } from './editor-input';
import { importBoardFile } from './model';
import { circleFileLimit, contribution, type Contribution } from './rank-circle-model';
import { OutsideChoices, ReplacementReview } from './rank-circle-review';

export function sourceName(source: Contribution) {
  return source.id ? '#' + source.id + ' · ' + source.filename : m.rank_challenge_answer();
}

type Target = { current: Contribution; opener: RefObject<HTMLButtonElement | null> };

function SourceMenu({
  source,
  busy,
  read,
  remove,
}: {
  source: Contribution;
  busy: boolean;
  read: (node: HTMLInputElement, target: Target) => void;
  remove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const label = sourceName(source);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => read(event.currentTarget, { current: source, opener })}
      />
      <Menu
        title={label}
        trigger={
          <Button
            ref={opener}
            type="button"
            size="icon"
            variant="ghost"
            className="ui-touch-target"
            aria-label={m.thread_content_more_actions() + ' ' + label}
            disabled={busy}
          >
            <Ellipsis aria-hidden />
          </Button>
        }
        entries={[
          {
            type: 'item',
            label: m.rank_circle_replace(),
            icon: <RefreshCw aria-hidden />,
            onSelect: () => input.current?.click(),
          },
          { type: 'destructive', label: m.library_remove(), icon: <Trash2 aria-hidden />, onSelect: remove },
        ]}
      />
    </>
  );
}

type Props = {
  sources: Contribution[];
  update: (files: Contribution[]) => void;
  name: (item: BoardItem) => string;
};

export function CircleFiles({ sources, update, name }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<Target & { incoming: Contribution }>();
  const [errors, setErrors] = useState<{ target: Target | undefined; issues: string[] }>();
  const alert = useRef<HTMLDivElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const removed = useRef(false);
  useLayoutEffect(() => {
    if (removed.current) add.current?.focus();
    removed.current = false;
  }, [sources]);
  useLayoutEffect(() => {
    if (!errors) return;
    (errors.target?.opener ?? add).current?.focus();
    alert.current?.scrollIntoView({ block: 'nearest' });
  }, [errors]);

  function report(id: number) {
    if (!errors || (errors.target?.current.id ?? 0) !== id) return null;
    return (
      <div role="alert" ref={alert}>
        {errors.issues.map((issue, index) => (
          <p key={index}>{issue}</p>
        ))}
      </div>
    );
  }

  const roster = sources[0]!.positions;
  async function read(node: HTMLInputElement, target?: Target) {
    const current = target?.current;
    const files = node.files;
    if (!files?.length) return;
    const capacity = current ? 1 : circleFileLimit - (sources.length - 1);
    if (files.length > capacity) {
      node.value = '';
      setErrors({
        target,
        issues: [current ? m.rank_file_error() : m.rank_circle_limit({ count: circleFileLimit })],
      });
      return;
    }
    const batch = Array.from(files);
    node.value = '';
    setErrors(undefined);
    setBusy(true);
    const next = [...sources];
    const issues: string[] = [];
    for (const file of batch) {
      try {
        const { board, answer: details } = await importBoardFile(file, true);
        if (!node.isConnected) return;
        if (!challengeFormat(board)) {
          issues.push(file.name + ' · ' + m.rank_challenge_format());
          continue;
        }
        const answer = contribution(board, file.name, current?.id ?? next.at(-1)!.id + 1, details);
        const copy = next.find((source) => source.id !== current?.id && source.signature === answer.signature);
        if (copy) issues.push(file.name + ' · ' + m.rank_circle_duplicate({ source: sourceName(copy) }));
        else if (target) setReview({ ...target, incoming: answer });
        else next.push(answer);
      } catch {
        if (!node.isConnected) return;
        issues.push(file.name + ' · ' + m.rank_file_error());
      }
    }
    if (!current) update(next);
    if (issues.length) setErrors({ target, issues });
    setBusy(false);
  }
  return (
    <>
      <p>{m.rank_circle_help({ count: circleFileLimit })}</p>
      <input
        ref={input}
        type="file"
        multiple
        accept=".json,application/json"
        hidden
        onChange={(e) => void read(e.currentTarget)}
      />
      <Button
        ref={add}
        type="button"
        className="ui-control justify-self-start"
        onClick={() => input.current?.click()}
        disabled={busy || sources.length > circleFileLimit}
      >
        <Upload aria-hidden />
        {busy ? m.candidate_loading() : m.rank_circle_add()}
      </Button>
      {report(0)}
      <ul className="divide-y border-y">
        {sources.map((source) => {
          const { board, positions, id } = source;
          let matched = 0;
          for (const [key, entry] of positions) if (entry?.level != null && roster.get(key)) matched++;
          const label = sourceName(source);
          return (
            <li key={id} className="py-1">
              <div className="flex items-center gap-2">
                <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 px-1 py-2">
                  <Checkbox
                    checked={source.included}
                    disabled={busy || (!id && sources.some((file) => file.id && file.signature === source.signature))}
                    onCheckedChange={(included) => {
                      update(sources.map((row) => (row === source ? { ...row, included } : row)));
                    }}
                  />
                  <span className="min-w-0">
                    <bdi className="block font-medium">{label}</bdi>
                    <span className="text-muted-foreground">
                      {boardNames()[board.kind]} · {m.rank_circle_match({ count: matched, total: board.items.length })}
                    </span>
                  </span>
                </label>
                {id ? (
                  <SourceMenu
                    source={source}
                    busy={busy}
                    read={read}
                    remove={() => {
                      removed.current = true;
                      setErrors(undefined);
                      update(sources.filter((row) => row !== source));
                    }}
                  />
                ) : null}
              </div>
              {id ? report(id) : null}
              <div className="ms-8">
                <OutsideChoices source={source} roster={roster} name={name} />
              </div>
            </li>
          );
        })}
      </ul>
      {review ? (
        <ReplacementReview
          {...review}
          roster={roster}
          name={name}
          cancel={() => setReview(undefined)}
          apply={() => {
            update(
              sources.map((row) => (row === review.current ? { ...review.incoming, included: row.included } : row)),
            );
            setReview(undefined);
          }}
        />
      ) : null}
    </>
  );
}
