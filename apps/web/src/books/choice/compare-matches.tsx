import { previewFacts, type ChoiceEvidence } from '@rezics/client/reading-choice';
import {
  inferenceReplyLimit,
  isInferenceTask,
  readBookAnswer,
  type PreviewFacts,
  type ShortlistRanking,
  type ShortlistTask,
} from '@rezics/operations/inference';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { PlatformAgent } from '../../ai/hosted';
import { HostedReview, type HostedSession } from '../../ai/hosted-review';
import { signalCopy } from '../../library/reading-signals/copy';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import { parseTemplateJson } from '../../templates/portable';
import { choiceCopy } from './copy';
import type { ChoicePort } from './port';

type Candidate = { row: ChoiceEvidence; facts: PreviewFacts; title: string };
type Props = {
  rows: ChoiceEvidence[];
  port: ChoicePort;
  intent: string;
  reading: boolean;
  revision: number;
  children: (rows: ChoiceEvidence[]) => ReactNode;
};

function candidates(rows: ChoiceEvidence[]) {
  const options = rows.flatMap((row) => {
    const facts = previewFacts(row);
    return facts ? [{ row, facts }] : [];
  });
  const peers = identityPeers(
    options,
    ({ row }) => row.book.subjectId,
    ({ facts }) => [facts.title],
  );
  return options.map(({ row, facts }): Candidate => {
    const same = peers.get(row.book.subjectId);
    const title = same ? facts.title + ' · ' + shortenIdentifier(row.book.subjectId, same) : facts.title;
    return { row, facts, title };
  });
}

// Preserve the native scan and queue actions. Only the selected positions in this exact window can move.
export function CompareMatches({ rows, port, intent, reading, revision, children }: Props) {
  const [order, setOrder] = useState<{ revision: number; sorted: ChoiceEvidence[] }>();
  const applied = order?.revision === revision ? order.sorted : null;
  const choices = candidates(rows);
  const result = useRef<HTMLDivElement>(null);
  const viewer = port.viewer;
  const apply = (ranked: ChoiceEvidence[]) => {
    if (!port.current() || reading) return;
    const selected = new Set(ranked);
    let next = 0;
    const sorted = rows.map((row) => (selected.has(row) ? ranked[next++]! : row));
    setOrder({ revision, sorted });
    requestAnimationFrame(() => {
      if (!port.current()) return;
      result.current?.focus({ preventScroll: true });
      result.current?.scrollIntoView({ block: 'start' });
    });
  };
  return (
    <>
      {viewer && choices.length >= 2 && !reading && (
        <PlatformAgent key={revision} viewer={viewer} label={m.ai_shortlist_compare()}>
          {(session) => (
            <CompareSelection choices={choices} intent={intent} session={session} port={port} apply={apply} />
          )}
        </PlatformAgent>
      )}
      <div ref={result} tabIndex={-1} className="scroll-my-2">
        {applied && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="font-medium">
              {m.ai_shortlist_sorted()}
            </p>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              onClick={() => {
                setOrder(undefined);
                result.current?.focus();
              }}
            >
              {m.ai_shortlist_original()}
            </Button>
          </div>
        )}
        {children(applied ?? rows)}
      </div>
    </>
  );
}

function CompareSelection({
  choices,
  intent,
  session,
  port,
  apply,
}: {
  choices: Candidate[];
  intent: string;
  session: HostedSession;
  port: ChoicePort;
  apply: (rows: ChoiceEvidence[]) => void;
}) {
  const [request, edit] = useState(intent === choiceCopy[getLocale()].preview ? '' : intent);
  const [included, choose] = useState(() => new Set(choices.map(({ row }) => row.book.subjectId)));
  const [task, review] = useState<ShortlistTask>();
  const [invalid, warn] = useState(false);
  const [ranking, arrange] = useState<ShortlistRanking>();
  const section = useRef<HTMLDivElement>(null);
  const prompt = useRef<HTMLDivElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const selected = choices.filter(({ row }) => included.has(row.book.subjectId));
  const current = () => port.current() && session.current() && port.viewer === session.accountId;
  const move = (index: number, step: number) => {
    if (!ranking || !current() || !ranking[index + step]) return;
    const changed = [...ranking];
    changed.splice(index + step, 0, ...changed.splice(index, 1));
    arrange(changed);
  };
  useLayoutEffect(() => {
    if (!task) return;
    prompt.current?.focus();
  }, [task]);
  if (!task) {
    return (
      <div className="grid gap-2 pb-3 leading-relaxed">
        <p className="text-muted-foreground">{m.ai_shortlist_disclosure()}</p>
        <label className="grid gap-1 font-medium">
          {m.ai_shortlist_question()}
          <Textarea
            className="max-h-36 font-normal"
            value={request}
            maxLength={1000}
            autoComplete="off"
            onChange={(event) => edit(event.currentTarget.value)}
          />
        </label>
        <div className="divide-y">
          {choices.map(({ row, title }) => {
            const id = row.book.subjectId;
            return (
              <label className="flex min-h-11 cursor-pointer items-center gap-3 py-1.5 wrap-anywhere" key={id}>
                <Checkbox
                  checked={included.has(id)}
                  onCheckedChange={(checked) => {
                    warn(false);
                    const next = new Set(included);
                    if (checked) next.add(id);
                    else next.delete(id);
                    choose(next);
                  }}
                />
                <bdi>{title}</bdi>
              </label>
            );
          })}
        </div>
        <Button
          ref={editButton}
          type="button"
          className="min-h-11 justify-self-start"
          variant="outline"
          disabled={!request.trim() || selected.length < 2}
          onClick={() => {
            const proposal: ShortlistTask = {
              purpose: 'book_shortlist',
              ticket: crypto.randomUUID().replaceAll('-', ''),
              request: request.trim(),
              books: selected.map(({ facts }) => facts),
            };
            if (!current()) return;
            if (isInferenceTask(proposal)) review(proposal);
            else warn(true);
          }}
        >
          {m.ai_shortlist_check()}
        </Button>
        {invalid && <p role="alert">{m.ai_shortlist_invalid()}</p>}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-3 pb-3 wrap-anywhere" ref={section}>
      <div ref={prompt} tabIndex={-1} className="scroll-my-3 space-y-2">
        {!ranking && (
          <ol className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground" aria-label={m.ai_shortlist_selected()}>
            {selected.map(({ row, title }, index) => (
              <li key={row.book.subjectId}>
                {index + 1}. <bdi>{title}</bdi>
              </li>
            ))}
          </ol>
        )}
        <HostedReview
          {...session}
          task={task}
          current={current}
          back={() => {
            review(undefined);
            requestAnimationFrame(() => editButton.current?.focus());
          }}
          accept={(text) => {
            if (!current() || text.length > inferenceReplyLimit) return false;
            const reply = readBookAnswer(task, parseTemplateJson(text));
            if (!reply || !('ranking' in reply)) return false;
            arrange(reply.ranking);
            return true;
          }}
        />
      </div>
      {ranking && (
        <>
          <h5 className="text-base font-semibold">{m.ai_shortlist_reason()}</h5>
          <p className="text-muted-foreground">{m.ai_shortlist_review()}</p>
          <ol className="divide-y" aria-live="polite" aria-atomic="true">
            {ranking.map(({ number, fact, reason }, index) => {
              const { title, facts, row } = selected[number - 1]!;
              return (
                <li
                  key={row.book.subjectId}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-2 gap-y-1 py-2"
                >
                  <div className="self-center">
                    <p className="font-medium">
                      <span className="tabular-nums">{index + 1}. </span>
                      <bdi>{title}</bdi>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      <bdi>{factLabel(facts, fact)}</bdi>
                    </p>
                  </div>
                  <div className="flex">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-11 aria-disabled:cursor-default aria-disabled:opacity-35"
                      aria-label={m.studio_book_move_up_title({ title })}
                      aria-disabled={!index}
                      onClick={() => move(index, -1)}
                    >
                      <ArrowUp aria-hidden />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-11 aria-disabled:cursor-default aria-disabled:opacity-35"
                      aria-label={m.studio_book_move_down_title({ title })}
                      aria-disabled={index === ranking.length - 1}
                      onClick={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden />
                    </Button>
                  </div>
                  <p className="col-span-2 leading-relaxed">
                    <bdi>{reason}</bdi>
                  </p>
                </li>
              );
            })}
          </ol>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              onClick={() => {
                if (!current()) return;
                apply(ranking.map(({ number }) => selected[number - 1]!.row));
                const parent = section.current?.closest('details');
                if (parent) parent.open = false;
              }}
            >
              {m.ai_shortlist_apply()}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              variant="outline"
              onClick={() => {
                const parent = section.current?.closest('details');
                if (parent) {
                  parent.open = false;
                  parent.querySelector('summary')?.focus();
                }
              }}
            >
              {m.action_cancel()}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function factLabel(facts: PreviewFacts, key: ShortlistRanking[number]['fact']) {
  const locale = getLocale();
  const labels = signalCopy[locale];
  switch (key) {
    case 'languages':
      return facts.languages.map((lang) => languageName(lang, locale) ?? lang).join(' / ');
    case 'characterCount':
      return m.book_overview_characters({ count: facts.characterCount!.toLocaleString(locale) });
    case 'moods':
    case 'focus':
      return facts[key].map((v) => labels[v]).join(' · ');
    case 'pace':
    case 'difficulty':
      return labels[facts[key]!];
    case 'unknown':
      return m.ai_shortlist_unknown();
  }
}
