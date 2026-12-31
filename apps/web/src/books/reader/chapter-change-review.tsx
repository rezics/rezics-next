import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useRef, useState } from 'react';
import { HandoffExchange } from '../../ai/handoff';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { ComparedText, comparePassages } from '../../studio/manuscript-text-diff';
import type { ChangeAnswer } from './chapter-change';
import type { ChapterReview, ReviewResult } from './chapter-change-read';
import { Evidence } from './reader-handoff';
import type { BookChapterAddress } from './source';

type Step = {
  index: number;
  mode: 'read' | 'ask' | 'open';
  answer?: ChangeAnswer;
  expected?: ChapterReview;
};
export type ReviewRequest = {
  earlierOpen: boolean;
  locale: Locale;
  active: () => boolean;
  read: (index: number, signal: AbortSignal) => Promise<ReviewResult>;
  open: (target: BookChapterAddress) => void;
};

const sides = ['earlier', 'current'] as const;
function label(side: (typeof sides)[number]) {
  return side === 'earlier' ? m.book_reader_earlier_published_version() : m.book_reader_current_publication();
}

function Excerpts({
  review,
  locale,
  answer,
}: {
  review: ChapterReview;
  locale: Locale;
  answer: ChangeAnswer | undefined;
}) {
  const { changes } = review;
  const pair = changes.state === 'pair' ? changes : null;
  const earlier = pair?.context.earlier;
  const current = pair?.context.current;
  const difference = earlier && current && comparePassages(earlier.text, current.text, locale);
  const moved =
    earlier &&
    current &&
    (earlier.position.passage !== current.position.passage || earlier.position.offset !== current.position.offset);
  const versions = sides.map((side) => review[side].selection.body.revisionId);
  return (
    <>
      <div className="grid gap-1" role="status">
        {review.moved && <p>{m.ai_handoff_reader_change_moved()}</p>}
        {changes.state === 'empty' && <p>{m.ai_handoff_reader_change_empty()}</p>}
        {changes.state === 'uncertain' && <p>{m.ai_handoff_reader_change_uncertain()}</p>}
        {pair && (
          <>
            <p className="font-medium">
              {earlier?.text !== current?.text
                ? m.ai_handoff_reader_change_words()
                : moved
                  ? m.ai_handoff_reader_change_location()
                  : m.ai_handoff_reader_change_same()}{' '}
              {pair.reordered && m.ai_handoff_reader_change_order()}
            </p>
            {pair.partial && <p className="text-muted-foreground">{m.ai_handoff_reader_change_partial()}</p>}
            {pair.clipped && <p className="text-muted-foreground">{m.ai_handoff_reader_change_clipped()}</p>}
          </>
        )}
      </div>
      <div data-slot="reader-editions" className="grid min-w-0 gap-4 sm:grid-cols-2 sm:gap-6">
        {sides.map((side) => {
          const address = review[side];
          const { body, bodyLanguage } = address.selection;
          const excerpt = pair?.context[side];
          const version = shortenIdentifier(body.revisionId, versions);
          return (
            <div key={side} className="grid min-w-0 content-start gap-1.5">
              <h3 className="grid gap-0.5 font-medium">
                <span>
                  {label(side)}
                  {review.slots && <> · {m.literary_edition_chapters_entry({ number: review.slots[side] })}</>}
                </span>
                <span className="text-xs font-normal text-muted-foreground">
                  {excerpt
                    ? m.ai_handoff_reader_position({ passage: excerpt.position.passage, version })
                    : m.book_reader_offline_version({ id: version })}
                </span>
              </h3>
              {excerpt && difference && (
                <blockquote
                  lang={bodyLanguage ?? ''}
                  dir="auto"
                  className="font-serif text-base leading-6 whitespace-pre-wrap"
                >
                  {answer ? (
                    <Evidence text={excerpt.text} citations={answer[side]} />
                  ) : (
                    <ComparedText runs={side === 'earlier' ? difference.before : difference.after} />
                  )}
                </blockquote>
              )}
            </div>
          );
        })}
      </div>
      <NativeDisclosure label={m.ai_handoff_reader_change_details()}>
        <div className="grid min-w-0 gap-4 text-xs leading-relaxed sm:grid-cols-2 sm:gap-6">
          {sides.map((side) => {
            const { publication, selection } = review[side];
            const { body, bodyLanguage, occurrenceId } = selection;
            const position = pair?.context[side].position;
            return (
              <div key={side} className="grid min-w-0 content-start gap-1">
                <h4 className="font-semibold">
                  {label(side)} · {bodyLanguage ?? m.book_reader_language_unknown()}
                </h4>
                <bdi>{m.ai_handoff_reader_change_release({ release: publication.releaseRevisionId! })}</bdi>
                <bdi>
                  {m.ai_handoff_reader_change_source({
                    chapter: occurrenceId,
                    source: 'postId' in body ? body.postId : body.documentId,
                  })}
                </bdi>
                <bdi>{m.ai_handoff_passage_version({ version: body.revisionId })}</bdi>
                {position && (
                  <p>
                    {m.ai_handoff_reader_change_range({
                      passage: position.passage,
                      start: position.offset + 1,
                      end: position.through,
                    })}
                  </p>
                )}
                <bdi dir="ltr" className="text-muted-foreground">
                  SHA-256 {body.sha256}
                </bdi>
              </div>
            );
          })}
        </div>
      </NativeDisclosure>
    </>
  );
}

export function ChapterChangeReview({ request, close }: { request: ReviewRequest; close: () => void }) {
  const [step, go] = useState<Step>({ index: 0, mode: 'read' });
  const [result, show] = useState<ReviewResult>();
  const panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    void request
      .read(step.index, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        if (!request.active()) return show({ state: 'changed' });
        if (next.state === 'ready') {
          if (step.expected && JSON.stringify(step.expected) !== JSON.stringify(next))
            return show({ state: 'changed' });
          if (step.mode === 'open') {
            request.open(request.earlierOpen ? next.current : next.earlier);
            return;
          }
        }
        show(next);
      })
      .catch(() => {
        if (!controller.signal.aborted) show({ state: 'unavailable' });
      });
    return () => controller.abort();
  }, [request, step]);
  useLayoutEffect(() => {
    if (!result) return;
    const target = step.mode === 'ask' ? panel.current?.querySelector('textarea') : null;
    (target ?? panel.current)?.focus({ preventScroll: true });
    (target ?? panel.current)?.scrollIntoView({ block: 'nearest' });
  }, [result, step]);

  function check(next: Step) {
    show(undefined);
    go(next);
  }
  if (!result) return <p role="status">{m.ai_handoff_reader_change_checking()}</p>;
  if (result.state !== 'ready')
    return (
      <div className="grid justify-items-start gap-3 text-sm" tabIndex={-1} ref={panel}>
        <p role="alert">
          {result.state === 'changed'
            ? m.ai_handoff_reader_change_changed()
            : result.state === 'unavailable'
              ? m.ai_handoff_reader_change_interrupted()
              : m.ai_handoff_reader_change_withheld()}
        </p>
        {result.state !== 'changed' && (
          <Button variant="outline" onClick={() => check({ ...step })}>
            {m.book_reader_retry()}
          </Button>
        )}
        <Button variant="ghost" onClick={close}>
          {m.ai_handoff_reader_change_stay()}
        </Button>
      </div>
    );
  const { changes } = result;
  const { index, mode, answer } = step;
  const ask = () => check({ index, mode: 'ask', expected: result });
  return (
    <div ref={panel} tabIndex={-1} className="grid min-w-0 gap-4 text-sm wrap-anywhere outline-none">
      {changes.state === 'pair' && changes.count > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
          <Button
            size="sm"
            variant="ghost"
            className="ui-control-sm"
            disabled={index + 1 >= changes.count}
            onClick={() => check({ index: index + 1, mode: 'read' })}
          >
            {m.ai_handoff_reader_change_older()}
          </Button>
          <span role="status">
            {m.ai_handoff_reader_change_count({ index: changes.count - index, count: changes.count })}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="ui-control-sm"
            disabled={!index}
            onClick={() => check({ index: index - 1, mode: 'read' })}
          >
            {m.ai_handoff_reader_change_newer()}
          </Button>
        </div>
      )}
      <Excerpts review={result} locale={request.locale} answer={answer} />
      {changes.state === 'pair' &&
        (mode === 'ask' ? (
          <div className="grid gap-3 border-t pt-3">
            <p className="text-muted-foreground">{m.ai_handoff_reader_change_share()}</p>
            <HandoffExchange
              context={changes.context}
              current={request.active}
              onReview={(proposal) => {
                if (proposal.kind === 'reader-change')
                  check({ index, mode: 'read', answer: proposal, expected: result });
              }}
            />
            <Button
              variant="ghost"
              className="ui-control w-fit"
              onClick={() => check({ index, mode: 'read', expected: result })}
            >
              {m.ai_handoff_passage_back()}
            </Button>
          </div>
        ) : (
          <div className="grid justify-items-start gap-2">
            {answer && (
              <div className="grid w-full gap-1.5 border-t pt-3">
                <h3 className="font-medium">{m.ai_handoff_reader_answer()}</h3>
                <p dir="auto" className="leading-relaxed">
                  {answer.answer}
                </p>
              </div>
            )}
            <Button variant="outline" className="ui-control" onClick={ask}>
              {answer ? m.ai_handoff_reader_change_another() : m.ai_handoff_request()}
            </Button>
          </div>
        ))}
      <div className="grid gap-2 border-t pt-3">
        <p className="text-xs leading-relaxed text-muted-foreground">{m.ai_handoff_reader_change_summary()}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" className="ui-control" onClick={close}>
            {m.ai_handoff_reader_change_stay()}
          </Button>
          <Button className="ui-control" onClick={() => check({ index, mode: 'open', expected: result })}>
            {request.earlierOpen ? m.ai_handoff_reader_change_current() : m.ai_handoff_reader_change_earlier()}
          </Button>
        </div>
      </div>
    </div>
  );
}
