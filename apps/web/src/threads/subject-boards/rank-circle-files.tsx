import type { BoardItem } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { challengeFormat, identity } from './challenge-model';
import { boardNames } from './editor-input';
import { importBoardFile } from './model';
import { circleFileLimit, contribution, type Contribution } from './rank-circle-model';

export function sourceName(source: Contribution) {
  return source.id ? '#' + source.id + ' · ' + source.filename : m.rank_challenge_answer();
}

type Props = {
  sources: Contribution[];
  update: (files: Contribution[]) => void;
  name: (item: BoardItem) => string;
};

export function CircleFiles({ sources, update, name }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const roster = sources[0]!.positions;
  async function read(node: HTMLInputElement) {
    const files = node.files;
    if (!files?.length) return;
    if (files.length + sources.length - 1 > circleFileLimit) {
      node.value = '';
      setErrors([m.rank_circle_limit({ count: circleFileLimit })]);
      return;
    }
    const batch = Array.from(files);
    node.value = '';
    setErrors([]);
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
        const answer = contribution(board, file.name, next.at(-1)!.id + 1, details);
        const copy = next.find((source) => source.signature === answer.signature);
        if (copy) issues.push(file.name + ' · ' + m.rank_circle_duplicate({ source: sourceName(copy) }));
        else next.push(answer);
      } catch {
        if (!node.isConnected) return;
        issues.push(file.name + ' · ' + m.rank_file_error());
      }
    }
    update(next);
    setErrors(issues);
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
        type="button"
        className="ui-control justify-self-start"
        onClick={() => input.current?.click()}
        disabled={busy || sources.length > circleFileLimit}
      >
        <Upload aria-hidden />
        {busy ? m.candidate_loading() : m.rank_circle_add()}
      </Button>
      {errors.length ? (
        <div role="alert">
          {errors.map((issue, index) => (
            <p key={index}>{issue}</p>
          ))}
        </div>
      ) : null}
      <ul className="divide-y border-y">
        {sources.map((source) => {
          const { board, positions, id } = source;
          const outside = board.items.filter((item) => !roster.has(identity(item)));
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
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="ui-touch-target"
                    aria-label={m.library_remove() + ' ' + label}
                    disabled={busy}
                    onClick={() => {
                      setErrors([]);
                      update(sources.filter((row) => row !== source));
                    }}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                ) : null}
              </div>
              {outside.length ? (
                <details className="ms-8">
                  <summary className="cursor-pointer py-2">{m.rank_circle_outside({ count: outside.length })}</summary>
                  <ul>
                    {outside.map((item) => (
                      <li key={item.key}>
                        <bdi>{name(item)}</bdi>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
