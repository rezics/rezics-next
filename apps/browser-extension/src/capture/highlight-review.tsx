import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, X } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Check } from '../controls';
import { hasQueryOrFragment } from './clip-export';
import { ExportPreview } from './export';
import { currentMark, readingNote, sourceLink, type PickedHighlight, type SourceChoice } from './reading-note';
import type { SavedClip } from './saved';
import { useCapture } from './services';

export function HighlightReview({
  picks,
  change,
  back,
  webOrigin,
}: {
  picks: PickedHighlight[];
  change: (picks: PickedHighlight[]) => void;
  back: () => void;
  webOrigin: string;
}) {
  const { readSelection } = useCapture();
  const [records, show] = useState<Map<string, SavedClip>>();
  const [choices, choose] = useState(new Map<string, SourceChoice>());
  const [notes, include] = useState(new Set<string>());
  const [error, fail] = useState(false);
  const output = useRef<HTMLDivElement>(null);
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

  async function verify() {
    try {
      const latest = await readSelection(ids);
      if (picks.every((pick) => currentMark(pick, latest.get(pick.id)))) return true;
      show(latest);
    } catch {
      fail(true);
    }
    include(new Set());
    choose(new Map());
    window.scrollTo(0, 0);
    return false;
  }

  function arrange(index: number, direction: number) {
    const next = ids.slice();
    const [id] = next.splice(index, 1);
    next.splice(index + direction, 0, id!);
    change(next.flatMap((key) => groups.get(key)!));
    requestAnimationFrame(() => rows.current?.children[index + direction]?.querySelector('h2')?.focus());
  }

  function remove(pick: PickedHighlight) {
    const remaining = picks.filter((item) => item.key !== pick.key);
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
      <div>
        <h1>Reading note</h1>
        <p>
          {picks.length} {picks.length === 1 ? 'highlight' : 'highlights'} · {ids.length}{' '}
          {ids.length === 1 ? 'source' : 'sources'}
        </p>
      </div>
      <p>
        Each excerpt includes its position and access date. Check the words for private links. Returning to Highlights
        resets sharing choices.
      </p>
      {error ? (
        <div className="stack items-start">
          <p role="alert">Could not check the saved copies. Your selection is intact.</p>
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
              <p role="alert">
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
                return (
                  <li key={id}>
                    <div className="row justify-between">
                      <strong>Source {index + 1}</strong>
                      {ids.length > 1 && (
                        <div className="row">
                          <Button
                            className="ui-touch-target"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={'Move source ' + (index + 1) + ' up'}
                            disabled={!index}
                            onClick={() => arrange(index, -1)}
                          >
                            <ArrowUp />
                          </Button>
                          <Button
                            className="ui-touch-target"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={'Move source ' + (index + 1) + ' down'}
                            disabled={index === ids.length - 1}
                            onClick={() => arrange(index, 1)}
                          >
                            <ArrowDown />
                          </Button>
                        </div>
                      )}
                    </div>
                    <h2 tabIndex={-1} dir="auto" className="scroll-mt-24">
                      {first.title}
                    </h2>
                    {clip && marks.every((pick) => currentMark(pick, clip)) ? (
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
                    {marks.map((pick) => {
                      const mark = currentMark(pick, clip);
                      return (
                        <div className="clip-copy-option" key={pick.key}>
                          <div className="row justify-between">
                            <small>{pick.label}</small>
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
                <ExportPreview webOrigin={webOrigin} sources={sources} verify={verify} />
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
