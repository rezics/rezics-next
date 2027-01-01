import { useEffect, useMemo, useRef, useState } from 'react';
import { sample, type Hit } from './find';
import { HighlightEditor, UnfinishedHighlight } from './highlight-editor';
import { location, readingParts, savedText, type Highlight } from './highlights';
import type { ResearchSet, SavedClip } from './saved';
import { useCapture, type CaptureServices } from './services';

function sameRange(a: Highlight | undefined, b: Pick<Highlight, 'start' | 'end'>) {
  return a?.start === b.start && a.end === b.end;
}

// Search can span a reading boundary, but a highlight must fit one part.
export function matchAction(hit: Hit, item: SavedClip, parts: string[]) {
  if (!hit.body) return;
  const { part, offset, label } = location(parts, hit.start);
  if (hit.end > offset + parts[part]!.length || hit.end - hit.start > 1200) return { label };
  const action = sameRange(item.highlightDraft, hit)
    ? 'Resume draft'
    : item.highlights?.some((mark) => sameRange(mark, hit))
      ? 'Edit highlight'
      : 'Highlight match';
  return { label, action };
}

async function check(port: CaptureServices, item: SavedClip, set?: ResearchSet) {
  const current = (await port.readSelection(set ?? [item.id], item.id)).get(item.id);
  if (
    !current ||
    current.id !== item.id ||
    current.mode !== item.mode ||
    current.captured !== item.captured ||
    current.url !== item.url ||
    current.revision !== item.revision ||
    current.title !== item.title ||
    savedText(current) !== savedText(item) ||
    current.note !== item.note ||
    JSON.stringify(current.highlights) !== JSON.stringify(item.highlights) ||
    JSON.stringify(current.highlightDraft) !== JSON.stringify(item.highlightDraft)
  )
    throw Error('This copy changed or was removed. Retry the search to choose a current copy.');
  return current;
}

export function MatchHighlight({
  source,
  hit,
  set,
  done,
  unavailable,
}: {
  source: SavedClip;
  hit: Hit;
  set?: ResearchSet;
  done: (copy: SavedClip) => void;
  unavailable: (message: string) => void;
}) {
  const port = useCapture();
  const [item, show] = useState<SavedClip>();
  const [resume, choose] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const text = savedText(source);
  const parts = useMemo(() => readingParts(text), [text]);
  // Keep draft can write and leave within one event. The callback must see that revision.
  const latest = useRef(source);
  const mounted = useRef(false);

  useEffect(() => {
    let active = true;
    mounted.current = true;
    window.scrollTo(0, 0);
    void check(port, source, set).then(
      (current) => {
        if (active) show(current);
      },
      (problem) => {
        if (active) unavailable(problem.message);
      },
    );
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [port, source, set, unavailable]);

  async function verify() {
    try {
      return await check(port, latest.current, set);
    } catch (problem) {
      if (mounted.current)
        unavailable(problem instanceof Error ? problem.message : 'Retry the search to check the saved copy.');
    }
  }

  async function store(change: Pick<SavedClip, 'highlights' | 'highlightDraft'>) {
    const current = await verify();
    if (!mounted.current || !current) return;
    try {
      const next = await port.updateClip({ ...current, ...change });
      if ('duplicate' in next) throw Error('Reopen the saved clip.');
      latest.current = next;
      return next;
    } catch (problem) {
      // A concurrent write can win between the read and the transactional revision check.
      if (await verify()) throw problem;
    }
  }

  async function leave() {
    wait(true);
    const current = await verify();
    if (mounted.current && current) done(current);
  }

  async function resumeDraft() {
    wait(true);
    const current = await verify();
    if (mounted.current && current) {
      choose(true);
      wait(false);
    }
  }

  if (!item) return <p role="status">Checking the saved copy…</p>;
  const pending = item.highlightDraft;
  const marks = item.highlights ?? [];
  if (pending && !resume && !sameRange(pending, hit))
    return busy ? (
      <p role="status">Checking the saved copy…</p>
    ) : (
      <UnfinishedHighlight
        text={text}
        parts={parts}
        highlightDraft={pending}
        resume={() => void resumeDraft()}
        back={() => void leave()}
        label="Back to match"
      />
    );

  const initial = pending ?? marks.find((mark) => sameRange(mark, hit)) ?? { start: hit.start, end: hit.end, note: '' };
  return (
    <div className="stack clip-match-editor">
      <small dir="auto">
        {item.title} · {new Date(item.captured).toLocaleString()}
      </small>
      <HighlightEditor
        initial={initial}
        context={sample({ ...initial, text })}
        pending={pending}
        text={text}
        parts={parts}
        marks={marks}
        cancel={() => void leave()}
        saveDraft={async (highlightDraft) => {
          const next = await store({ highlightDraft });
          if (mounted.current && next) show(next);
        }}
        save={async (highlights) => {
          wait(true);
          fail('');
          try {
            const next = await store({ highlights, highlightDraft: undefined });
            if (mounted.current && next) done(next);
          } catch (problem) {
            fail(problem instanceof Error ? problem.message : 'Could not save the highlight.');
            wait(false);
          }
        }}
        busy={busy}
        error={error}
      />
    </div>
  );
}
