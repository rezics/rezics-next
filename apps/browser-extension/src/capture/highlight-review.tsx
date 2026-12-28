import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Bookmark, Undo2, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from '../controls';
import { hasQueryOrFragment } from './clip-export';
import { ExportPreview } from './export';
import { currentMark, readingNote, sourceLink, type PickedHighlight, type SourceChoice } from './reading-note';
import type { SavedClip } from './saved';
import { SaveSelection } from './saved-selections';
import { useCapture } from './services';
import { AccountTransfer } from './account-transfer';

function MoveButtons({
  index,
  count,
  location,
  move,
}: {
  index: number;
  count: number;
  location?: string;
  move: (step: -1 | 1, button: HTMLButtonElement) => void;
}) {
  const target = (location ? 'highlight ' : 'source ') + (index + 1);
  return ([-1, 1] as const).map((step) => {
    const up = step < 0;
    const Icon = up ? ArrowUp : ArrowDown;
    const label = 'Move ' + target + (up ? ' up' : ' down');
    return (
      <Button
        key={step}
        className="ui-touch-target aria-disabled:opacity-50"
        size="icon-sm"
        variant="ghost"
        title={label}
        aria-label={location ? label + ' · ' + location : label}
        focusableWhenDisabled={!!location}
        disabled={up ? !index : index === count - 1}
        onClick={(event) => move(step, event.currentTarget)}
      >
        <Icon />
      </Button>
    );
  });
}

export function HighlightReview({
  origin,
  picks,
  change,
  back,
  webOrigin,
}: {
  origin: string;
  picks: PickedHighlight[];
  change: (picks: PickedHighlight[]) => void;
  back: () => void;
  webOrigin: string;
}) {
  const { readSelection } = useCapture();
  const [records, show] = useState<Map<string, SavedClip>>();
  const [choices, choose] = useState(new Map<string, SourceChoice>());
  const [notes, include] = useState(new Set<string>());
  const [undo, setUndo] = useState(new Map<string, PickedHighlight[]>());
  const [movement, announce] = useState('');
  const [error, fail] = useState(false);
  const [saving, save] = useState(false);
  const [notice, tell] = useState(origin ? 'Opened “' + origin + '” with sharing choices reset.' : '');
  const saveButton = useRef<HTMLButtonElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  const rows = useRef<HTMLOListElement>(null);
  const groups = Map.groupBy(picks, (pick) => pick.id);
  const ids = [...groups.keys()];
  const [requested, request] = useState(ids);
  const sources = records && readingNote(groups, records, choices, notes);

  useEffect(() => {
    let active = true;
    void readSelection(requested).then(
      (snapshot) => {
        if (active) show(snapshot);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [requested, readSelection]);

  async function verify(signal?: AbortSignal) {
    try {
      const latest = await readSelection(ids);
      if (signal?.aborted) return false;
      if (picks.every((pick) => currentMark(pick, latest.get(pick.id)))) {
        if (!signal) show(latest);
        return true;
      }
      show(latest);
    } catch {
      if (signal?.aborted) return false;
      fail(true);
    }
    include(new Set());
    choose(new Map());
    requestAnimationFrame(() => {
      if (!problem.current || problem.current.closest('[hidden]')) return;
      problem.current.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
    return false;
  }

  function arrange(index: number, direction: number) {
    const next = ids.slice();
    const [id] = next.splice(index, 1);
    next.splice(index + direction, 0, id!);
    tell('');
    change(next.flatMap((key) => groups.get(key)!));
    requestAnimationFrame(() => rows.current?.children[index + direction]?.querySelector('h2')?.focus());
  }

  function orderMarks(id: string, ordered: PickedHighlight[], previous?: PickedHighlight[]) {
    const history = new Map(undo);
    if (previous) history.set(id, previous);
    else history.delete(id);
    setUndo(history);
    tell('');
    change(ids.flatMap((key) => (key === id ? ordered : groups.get(key)!)));
  }

  function restoreOrder(id: string, index: number, marks: PickedHighlight[]) {
    const previous = undo.get(id);
    if (previous) orderMarks(id, previous);
    else
      orderMarks(
        id,
        marks.toSorted((a, b) => a.start - b.start),
        marks,
      );
    announce((previous ? 'Previous order' : 'Reading order') + ' restored for source ' + (index + 1) + '.');
  }

  function moveMark(id: string, from: number, to: number, button: HTMLButtonElement) {
    const ordered = groups.get(id)!.slice();
    if (to < 0 || to >= ordered.length) return;
    const pick = ordered[from]!;
    ordered.splice(from, 1);
    ordered.splice(to, 0, pick);
    orderMarks(id, ordered);
    announce(
      pick.label + ' moved to ' + (to + 1) + ' of ' + ordered.length + ' in source ' + (ids.indexOf(id) + 1) + '.',
    );
    // The same keyed button can move outside the viewport or lose keyboard focus.
    requestAnimationFrame(() => {
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: 'nearest' });
    });
  }

  function remove(pick: PickedHighlight) {
    const history = new Map(undo);
    history.delete(pick.id);
    setUndo(history);
    const remaining = picks.filter((item) => item.key !== pick.key);
    tell('');
    change(remaining);
    if (!remaining.length) back();
    else {
      const index = [...groups.values()].flat().indexOf(pick);
      requestAnimationFrame(() => {
        const list = rows.current;
        const next =
          list?.querySelector<HTMLButtonElement>('[data-stale]') ??
          list?.querySelectorAll('blockquote')[Math.min(index, remaining.length - 1)];
        next?.focus();
      });
    }
  }

  if (saving)
    return (
      <SaveSelection
        picks={[...groups.values()].flat()}
        close={(name) => {
          save(false);
          const focusSave = () => requestAnimationFrame(() => saveButton.current?.focus());
          if (name) {
            tell('Saved “' + name + '” in Highlights → Saved selections.');
            focusSave();
          } else {
            // A failed save may have found a retired mark. Keep the old preview unmounted until checked.
            show(undefined);
            void verify().then((valid) => {
              if (valid) focusSave();
            });
          }
        }}
      />
    );

  return (
    <section className="stack clip-review">
      <div className="clip-status row justify-between">
        <Button autoFocus className="ui-control-sm" variant="ghost" size="sm" onClick={back}>
          <ArrowLeft aria-hidden /> Highlights
        </Button>
        {sources && !error && (
          <Button
            variant="outline"
            size="sm"
            className="ui-control-sm clip-jump"
            onClick={() => {
              output.current?.querySelector('textarea')?.focus({ preventScroll: true });
              output.current?.scrollIntoView({ block: 'start' });
            }}
          >
            Preview <ArrowDown aria-hidden />
          </Button>
        )}
      </div>
      <div className="row justify-between">
        <div>
          <h1>Reading note</h1>
          <p>
            {picks.length} {picks.length === 1 ? 'highlight' : 'highlights'} · {ids.length}{' '}
            {ids.length === 1 ? 'source' : 'sources'}
          </p>
        </div>
        {sources && !error && (
          <Button
            ref={saveButton}
            className="ui-control-sm"
            size="sm"
            variant="outline"
            onClick={() => {
              tell('');
              save(true);
              window.scrollTo(0, 0);
            }}
          >
            <Bookmark aria-hidden /> Save selection
          </Button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      <p>
        Each excerpt includes its position and access date. Check the words for private links. Returning to Highlights
        resets sharing choices.
      </p>
      <span className="sr-only" role="status">
        {movement}
      </span>
      {error ? (
        <div className="stack items-start">
          <p role="alert" ref={problem} tabIndex={-1}>
            Could not check the saved copies. Your selection is intact.
          </p>
          <Button
            className="ui-control-sm"
            size="sm"
            onClick={() => {
              show(undefined);
              fail(false);
              request(ids);
            }}
          >
            Retry
          </Button>
        </div>
      ) : !records ? (
        <p role="status">Checking highlights…</p>
      ) : (
        <>
          {!sources && (
            <div className="stack items-start">
              <p role="alert" ref={problem} tabIndex={-1}>
                A saved copy changed or is missing. Remove the affected selections, then choose any replacements in
                Highlights.
              </p>
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                onClick={() => rows.current?.querySelector<HTMLButtonElement>('[data-stale]')?.focus()}
              >
                Show affected highlight <ArrowDown aria-hidden />
              </Button>
            </div>
          )}
          <div className="clip-composition">
            <ol className="clip-order" ref={rows}>
              {ids.map((id, index) => {
                const clip = records.get(id);
                const marks = groups.get(id)!;
                const first = marks[0]!;
                const url = clip && sourceLink(clip);
                const choice = choices.get(id);
                const previous = undo.get(id);
                const inOrder = marks.every((pick, i) => !i || pick.start > marks[i - 1]!.start);
                const current = clip && marks.every((pick) => currentMark(pick, clip));
                return (
                  <li key={id}>
                    <div className="row justify-between">
                      <strong>Source {index + 1}</strong>
                      {ids.length > 1 && (
                        <div className="row">
                          <MoveButtons index={index} count={ids.length} move={(step) => arrange(index, step)} />
                        </div>
                      )}
                    </div>
                    <h2 tabIndex={-1} dir="auto" className="scroll-mt-24">
                      {first.title}
                    </h2>
                    {clip && current ? (
                      <>
                        <small>
                          {[clip.author, clip.site, clip.published].filter(Boolean).join(' · ')} · Saved{' '}
                          {new Date(clip.captured).toLocaleString()}
                        </small>
                        <small dir="ltr">{url || first.host}</small>
                        <Check
                          checked={!!choice}
                          set={(on) => {
                            const next = new Map(choices);
                            if (on) next.set(id, 'citation');
                            else next.delete(id);
                            choose(next);
                          }}
                        >
                          Include citation<span className="sr-only"> for source {index + 1}</span>
                        </Check>
                        {choice && url && (
                          <Check
                            checked={choice === 'link'}
                            set={(on) => choose(new Map(choices).set(id, on ? 'link' : 'citation'))}
                          >
                            <span>
                              Include full URL{hasQueryOrFragment(url) && ', including query or fragment'}
                              <span className="sr-only"> for source {index + 1}</span>
                            </span>
                          </Check>
                        )}
                      </>
                    ) : (
                      <small>{first.host}</small>
                    )}
                    {current && marks.length > 1 && (
                      <div className="row justify-between">
                        <strong>{marks.length} highlights</strong>
                        <Button
                          size="sm"
                          className="ui-control-sm"
                          variant="outline"
                          disabled={inOrder && !previous}
                          onClick={() => restoreOrder(id, index, marks)}
                        >
                          {previous && <Undo2 aria-hidden />}
                          {previous ? 'Undo' : 'Reading order'}
                          <span className="sr-only">
                            {previous ? ' reading order' : ''} for source {index + 1}
                          </span>
                        </Button>
                      </div>
                    )}
                    {marks.map((pick, position) => {
                      const mark = currentMark(pick, clip);
                      return (
                        <div className="clip-copy-option" key={pick.key}>
                          <div className="row justify-between">
                            <div className="flex items-center gap-2">
                              {marks.length > 1 && <strong>{position + 1}.</strong>}
                              <small>{pick.label}</small>
                            </div>
                            <div className="flex">
                              {current && marks.length > 1 && (
                                <MoveButtons
                                  index={position}
                                  count={marks.length}
                                  location={'Source ' + (index + 1) + ' · ' + pick.label}
                                  move={(step, button) => moveMark(id, position, position + step, button)}
                                />
                              )}
                              <Button
                                variant="ghost"
                                className="ui-touch-target"
                                size="icon-sm"
                                data-stale={mark ? undefined : true}
                                aria-label={'Remove from note · Source ' + (index + 1) + ' · ' + pick.label}
                                onClick={() => remove(pick)}
                              >
                                <X />
                              </Button>
                            </div>
                          </div>
                          <blockquote dir="auto" tabIndex={0} className="clip-passage scroll-mt-24 whitespace-pre-wrap">
                            {pick.exact}
                          </blockquote>
                          {!mark && <p>{clip ? 'Changed since selection' : 'Missing from this device'}</p>}
                          {mark?.note && (
                            <>
                              <Check
                                checked={notes.has(pick.key)}
                                set={(on) => {
                                  const next = new Set(notes);
                                  if (on) next.add(pick.key);
                                  else next.delete(pick.key);
                                  include(next);
                                }}
                              >
                                Include private note
                                <span className="sr-only">
                                  {' '}
                                  · Source {index + 1} · {pick.label}
                                </span>
                              </Check>
                              <small dir="auto" className="whitespace-pre-wrap">
                                {mark.note}
                              </small>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </li>
                );
              })}
            </ol>
            {sources && (
              <div ref={output} className="clip-preview">
                {records && <AccountTransfer groups={groups} records={records} notes={notes} />}
                <ExportPreview webOrigin={webOrigin} sources={sources} verify={verify} guardSelection />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
