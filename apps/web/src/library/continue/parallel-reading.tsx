import { useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeftRightIcon, BookOpenIcon, Columns2Icon, XIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { m } from '../../paraglide/messages.js';
import type { Locale } from '../../paraglide/runtime.js';
import { languageName } from '../../subject/language';
import type { PassageKey, PassageRead, PassageResult } from './passage-directory-read';
import type { Comparison, PassageOrigin } from './passage-directory-return';
import { passageId } from './study-deck';

const side = (index: number) => (index === 0 ? 'A' : 'B');

function without(pair: Comparison, index: number): Comparison | undefined {
  return pair.length === 2 ? [pair[index === 0 ? 1 : 0]] : undefined;
}

type Selection = {
  pair: Comparison | undefined;
  change: (pair: Comparison | undefined) => void;
  opening: boolean;
};

export function ComparePassage({
  pair,
  change,
  target,
  opening,
  index,
}: Selection & { target: PassageKey; index: number }) {
  if (pair && index >= 0)
    return (
      <Button size="sm" variant="outline" disabled={opening} onClick={() => change(without(pair, index))}>
        {m.library_copy_compare_remove() + ' · ' + side(index)}
      </Button>
    );
  if (pair?.length === 2)
    return pair.map((item, i) => (
      <Button
        key={passageId(item)}
        size="sm"
        variant="outline"
        disabled={opening}
        onClick={() => change(i === 0 ? [target, pair[1]] : [pair[0], target])}
      >
        {m.library_passage_parallel_replace({ side: side(i) })}
      </Button>
    ));
  return (
    <Button size="sm" variant="outline" disabled={opening} onClick={() => change(pair ? [pair[0], target] : [target])}>
      <Columns2Icon aria-hidden />
      {m.library_passage_parallel_add()}
    </Button>
  );
}

type Props = Selection & {
  note: React.ReactNode;
  pair: Comparison;
  locale: Locale;
  returning: PassageOrigin | undefined;
  request: (action: PassageRead['action'], signal: AbortSignal) => Promise<PassageResult | undefined>;
  open: (target: PassageKey, failed: (failure: PassageResult) => void) => void;
  denied: () => void;
};

export function ParallelReading(props: Props) {
  const { pair, change, opening, returning } = props;
  const panel = useRef<HTMLElement>(null);
  const restore = useRef(returning);
  const title = m.library_passage_parallel_title();
  useLayoutEffect(() => {
    const origin = restore.current;
    restore.current = undefined;
    if (origin?.source === 'directory') return;
    const target = origin?.target;
    const index = target ? pair.findIndex((item) => passageId(item) === passageId(target)) : -1;
    const node = panel.current?.querySelectorAll('article')[index] ?? panel.current;
    node?.focus({ preventScroll: true });
    node?.scrollIntoView({ block: 'start' });
  }, [pair]);
  return (
    <section
      ref={panel}
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !opening) {
          event.preventDefault();
          change(undefined);
        }
      }}
      className="min-w-0 scroll-mt-20 space-y-3 border-y py-3 text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="me-auto text-base font-semibold tracking-tight">{title}</h3>
        {pair.length === 2 && (
          <Button
            variant="outline"
            size="sm"
            className="max-sm:min-w-11"
            title={m.subject_compare_swap()}
            disabled={opening}
            onClick={() => change([pair[1], pair[0]])}
          >
            <ArrowLeftRightIcon aria-hidden />
            <span className="max-sm:sr-only">{m.subject_compare_swap()}</span>
          </Button>
        )}
        <Button variant="ghost" size="sm" disabled={opening} onClick={() => change(undefined)}>
          {m.library_passage_parallel_end()}
        </Button>
      </div>
      <div className="grid min-w-0 divide-y md:grid-cols-2 md:divide-x md:divide-y-0">
        {pair.map((target, index) => (
          <ReadingSide key={passageId(target)} {...props} target={target} index={index} />
        ))}
        {pair.length === 1 && (
          <p className="pt-3 text-muted-foreground md:ps-5 md:pt-0">{m.library_passage_parallel_next()}</p>
        )}
      </div>
      {props.note}
    </section>
  );
}

function ReadingSide({
  target,
  index,
  pair,
  change,
  locale,
  opening,
  request,
  open,
  denied,
}: Props & { target: PassageKey; index: number }) {
  const [source, setSource] = useState<PassageResult>();
  const [attempt, setAttempt] = useState(0);
  const article = useRef<HTMLElement>(null);
  // A newly formed pair must check the retained bookmark too, even when it came from another page.
  useLayoutEffect(() => {
    const controller = new AbortController();
    setSource(undefined);
    void request({ kind: 'study', target }, controller.signal).then((result) => {
      if (controller.signal.aborted || !result) return;
      if (result.state === 'denied') return denied();
      setSource(result);
    });
    return () => controller.abort();
  }, [attempt, pair, target, request, denied]);
  const answer = source?.state === 'answer' ? source : undefined;
  const ref = shortenIdentifier(
    target.publicationRevisionId,
    pair.map((item) => item.publicationRevisionId),
  );
  const sameRelease = pair.filter((item) => item.publicationRevisionId === target.publicationRevisionId);
  const label = side(index);
  return (
    <article
      ref={article}
      aria-label={label}
      tabIndex={-1}
      className="min-w-0 scroll-mt-20 space-y-2 first:pb-3 last:pt-3 focus-visible:outline-2 focus-visible:outline-ring md:first:pe-5 md:first:pb-0 md:last:ps-5 md:last:pt-0"
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h4 className="font-semibold">
            <span className="me-2 text-muted-foreground">{label}</span>
            {answer && <bdi>{answer.title}</bdi>}
            {answer?.language && (
              <>
                {' '}
                · <bdi>{languageName(answer.language, locale) ?? answer.language}</bdi>
              </>
            )}
          </h4>
          {answer?.book && (
            <p className="text-muted-foreground">
              {m.library_passage_current()} · <bdi>{answer.book}</bdi>
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            {m.library_passage_release({ ref })}
            {sameRelease.length > 1 && (
              <>
                {' '}
                ·{' '}
                <bdi dir="ltr">
                  {shortenIdentifier(
                    target.id,
                    pair.map((item) => item.id),
                  )}
                </bdi>
              </>
            )}
          </p>
        </div>
        {pair.length === 2 && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="max-sm:min-w-11"
            disabled={opening}
            aria-label={m.library_copy_compare_remove() + ' · ' + label}
            onClick={() => change(without(pair, index))}
          >
            <XIcon aria-hidden />
          </Button>
        )}
      </header>
      {!source ? (
        <p role="status">{m.library_passage_loading()}</p>
      ) : answer ? (
        <>
          <blockquote lang={answer.language} dir="auto" className="text-base leading-relaxed whitespace-pre-line">
            {answer.excerpt}
          </blockquote>
          <Button
            variant="outline"
            size="sm"
            className="aria-disabled:opacity-50"
            aria-disabled={opening}
            onClick={() =>
              !opening &&
              open(target, (failure) => {
                setSource(failure);
                article.current?.focus();
              })
            }
          >
            <BookOpenIcon aria-hidden />
            {m.library_passage_open()}
          </Button>
        </>
      ) : (
        <div role="status" className="flex flex-wrap items-center gap-2">
          {source.state === 'missing'
            ? m.library_passage_missing()
            : source.state === 'withheld'
              ? m.library_passage_notebook_target_unavailable()
              : m.library_passage_error()}
          <Button
            size="sm"
            variant="outline"
            disabled={opening}
            onClick={() => {
              article.current?.focus();
              setAttempt((value) => value + 1);
            }}
          >
            {m.library_progress_retry()}
          </Button>
        </div>
      )}
    </article>
  );
}
