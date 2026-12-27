import type { Transaction } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';
import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from '@rezics/ui/shadcn/dialog';
import { ArrowDown, ArrowUp, ListTree } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { markdownSource } from './markdown-buffer.ts';
import { MoveDestinations, type DestinationPosition } from './move-destinations.tsx';
import { moveTransaction } from './scene-history.ts';
import type { MoveRequest, MoveReview } from './scene-move.ts';

type Review = Exclude<MoveReview, string>;

function Scene({ item, selected, target }: { item: Review['item']; selected?: boolean; target?: boolean }) {
  return (
    <li className={'rounded-xl px-3 py-1.5 sm:py-2.5 ' + (selected ? 'bg-muted' : '')}>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <bdi className="min-w-16 flex-1 font-semibold wrap-anywhere">{item.title}</bdi>
        {selected && (
          <span className="text-xs font-semibold text-destination">
            Moving{item.children ? ' · ' + item.children + (item.children === 1 ? ' subheading' : ' subheadings') : ''}
          </span>
        )}
        {target && <span className="text-xs font-semibold">Destination</span>}
        <span className="text-xs text-muted-foreground tabular-nums">
          {item.line === item.last ? 'Line ' + item.line : 'Lines ' + item.line + '–' + item.last}
        </span>
      </div>
      {item.opening && <bdi className="block wrap-anywhere">{item.opening}</bdi>}
    </li>
  );
}

export function MoveDialog({
  view,
  request,
  onApply,
  onCancel,
}: {
  view: EditorView;
  request: MoveRequest;
  onApply: (transaction: Transaction) => void;
  onCancel: () => void;
}) {
  const [snapshot] = useState(() => ({ doc: view.state.doc, source: markdownSource(view.state) }));
  const [target, setTarget] = useState(request);
  const [choosing, setChoosing] = useState(false);
  const [position, setPosition] = useState<DestinationPosition>({ query: '', active: 0 });
  const picker = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  const [result, setResult] = useState<{ target: MoveRequest; review: MoveReview }>();
  const [failed, setFailed] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const applied = useRef(false);
  const ready = result?.target === target;
  const review = typeof result?.review === 'object' ? result.review : null;
  const message = typeof result?.review === 'string' ? result.review : null;
  const stale = view.state.doc !== snapshot.doc || invalid;

  useEffect(() => {
    if (ready || stale) return;
    let worker: Worker | undefined;
    const fail = () => setFailed(true);
    try {
      worker = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<MoveReview>) => setResult({ target, review: data });
      worker.onerror = worker.onmessageerror = fail;
      worker.postMessage({ source: snapshot.source, move: target });
    } catch {
      fail();
    }
    return () => worker?.terminate();
  }, [target, snapshot, ready, stale]);

  function apply() {
    if (!review || !ready || failed || applied.current || view.composing) return;
    if (view.state.readOnly || view.state.doc !== snapshot.doc || markdownSource(view.state) !== snapshot.source)
      return setInvalid(true);
    const transaction = moveTransaction(view.state, snapshot.source, review);
    if (!transaction) return setInvalid(true);
    applied.current = true;
    onApply(transaction);
  }

  const { destination } = target;
  const direction = target.direction ?? review?.direction;
  const picking = choosing && !stale && !!review;
  useLayoutEffect(() => {
    if (!picking && returning.current) {
      returning.current = false;
      picker.current?.focus();
    }
  }, [picking]);

  function preview(next: MoveRequest) {
    setFailed(false);
    setTarget(next);
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent
        data-choosing={picking || undefined}
        className="flex max-h-[calc(100dvh-1rem)] data-choosing:h-[36rem] max-w-[calc(100%-1rem)] flex-col gap-2 overflow-auto p-4 sm:max-w-xl sm:gap-3 sm:p-6"
        showCloseButton={false}
        finalFocus={() => !applied.current}
        onKeyDownCapture={(event) => {
          if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) event.stopPropagation();
        }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <DialogTitle>{picking ? 'Choose a destination' : 'Move section'}</DialogTitle>
          <DialogDescription className="max-h-20 overflow-auto wrap-anywhere">
            {review?.parent ? <bdi>{review.parent}</bdi> : 'Manuscript'} · {review && 'H' + review.level + ' · '}Line{' '}
            {request.line}
          </DialogDescription>
        </div>
        {picking ? (
          <>
            <p className="shrink-0 truncate">
              Moving <bdi className="font-semibold">{review.item.title}</bdi>
            </p>
            <MoveDestinations
              source={snapshot.source}
              line={request.line}
              initial={position}
              onBack={() => setChoosing(false)}
              onPick={(line, next) => {
                setPosition(next);
                setChoosing(false);
                preview({ line: request.line, destination: { line, side: line < request.line ? 'before' : 'after' } });
              }}
            />
          </>
        ) : (
          <>
            {!stale && review && (review.up || review.down) && (
              <div className="flex flex-wrap gap-2" role="group" aria-label={destination ? 'Position' : 'Direction'}>
                {destination
                  ? (['before', 'after'] as const).map((side) => (
                      <Button
                        key={side}
                        variant={destination.side === side ? 'secondary' : 'outline'}
                        className="ui-control flex-1 aria-pressed:border-foreground"
                        aria-pressed={destination.side === side}
                        onClick={() => {
                          if (side !== destination.side)
                            preview({ line: request.line, destination: { line: destination.line, side } });
                        }}
                      >
                        {side === 'before' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                        {side === 'before' ? 'Before' : 'After'}
                      </Button>
                    ))
                  : (['up', 'down'] as const).map((choice) => (
                      <Button
                        key={choice}
                        variant={choice === direction && review[choice] ? 'secondary' : 'outline'}
                        className="ui-control flex-1 aria-pressed:border-foreground"
                        aria-pressed={choice === direction && review[choice]}
                        disabled={!review[choice]}
                        onClick={() => {
                          if (choice === direction) return;
                          preview({ line: request.line, direction: choice });
                        }}
                      >
                        {choice === 'up' ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
                        {choice === 'up' ? 'Move up' : 'Move down'}
                      </Button>
                    ))}
                <Button
                  ref={picker}
                  className="ui-control flex-auto"
                  variant="outline"
                  onClick={() => {
                    returning.current = true;
                    setChoosing(true);
                  }}
                >
                  <ListTree aria-hidden />
                  {destination ? 'Change heading…' : 'Choose heading…'}
                </Button>
              </div>
            )}
            <div aria-live="polite" className="min-h-24 overflow-auto overscroll-contain">
              {stale ? (
                'The draft changed. Cancel and choose the section again.'
              ) : failed ? (
                <p>
                  Couldn’t read the outline.{' '}
                  <Button
                    variant="link"
                    onClick={() => {
                      setFailed(false);
                      setTarget({ ...target });
                    }}
                  >
                    Retry
                  </Button>
                </p>
              ) : !ready ? (
                'Checking headings…'
              ) : !review ? (
                message
              ) : (
                <>
                  {typeof review.proposal === 'string' ? (
                    <p>{review.proposal}</p>
                  ) : (
                    <h3 className="text-xs text-muted-foreground">New order · Original line numbers</h3>
                  )}
                  <ol aria-label="Section order">
                    {review.before ? (
                      <Scene item={review.before} target={review.before.line === destination?.line} />
                    ) : (
                      typeof review.proposal !== 'string' && (
                        <li className="px-3 py-2 text-xs text-muted-foreground">First H{review.level} section</li>
                      )
                    )}
                    <Scene item={review.item} selected />
                    {review.after ? (
                      <Scene item={review.after} target={review.after.line === destination?.line} />
                    ) : (
                      typeof review.proposal !== 'string' && (
                        <li className="px-3 py-2 text-xs text-muted-foreground">Last H{review.level} section</li>
                      )
                    )}
                  </ol>
                </>
              )}
            </div>
            <DialogFooter className="flex-row justify-end">
              <Button className="ui-control" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
              <Button
                className="ui-control"
                disabled={!ready || stale || failed || !review || typeof review.proposal === 'string'}
                onClick={apply}
              >
                Apply to Draft
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
