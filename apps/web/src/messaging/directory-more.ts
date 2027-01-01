import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useRef, useState } from 'react';
import { messagingWindowPages, type useMessagingWindow } from './window';

export type DirectoryAdvance = ReturnType<typeof useMessagingWindow>['advance'] & {
  entry: string | undefined;
};

type Turn = { scope: string; target: string; known: ReadonlySet<string> };

// Filtering is local. Continue an admitted read only while it adds no visible
// choices and only while all of the existing pages can stay loaded.
export function useDirectoryMore(
  advance: DirectoryAdvance | undefined,
  load: (() => void) | undefined,
  selection: string,
  matches: readonly string[],
  initial: boolean,
) {
  const [turn, setTurn] = useState<Turn | null>(null);
  const first = useRef(false);
  const scope = JSON.stringify([advance?.entry, advance?.visit, selection]);
  const arrived = advance && turn?.target === advance.cursor;
  const done = !advance || !load || advance.failed || !advance.next || advance.pages >= messagingWindowPages;
  const stop = done || turn?.scope !== scope || (arrived && matches.some((id) => !turn?.known.has(id)));
  if (turn && stop) setTurn(null);

  function more() {
    first.current = true;
    setTurn(
      advance?.next && advance.pages < messagingWindowPages
        ? { scope, target: advance.next, known: new Set(matches) }
        : null,
    );
    load?.();
  }

  const empty = initial && !matches.length && advance?.pages === 1 && advance.visit === 0 && !advance.cursor;
  const follow = !done && !advance.busy && (turn ? arrived && !stop : empty);
  useVisibleRead(turn ?? scope, follow ? 0 : null, () => {
    if (!advance?.current() || (!turn && first.current)) return;
    more();
  });
  return more;
}
