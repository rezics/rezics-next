import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useState } from 'react';

/**
 * URL-based readers must admit each cursor through the route loader. Keep only
 * the three skipped addresses across its remounts, owned by the current scope.
 */
export type SparseTurn<Position extends string | number = string> = {
  target?: Position;
  skipped?: readonly (Position | null)[];
};

export function useSparseNavigation<Position extends string | number>({
  turn,
  cursor,
  next,
  prior,
  replace,
}: {
  turn?: SparseTurn<Position> | undefined;
  cursor: Position | null;
  /** Only a current empty page can offer an address. */
  next: Position | null | undefined;
  prior?: readonly (Position | undefined | null)[] | undefined;
  replace: (cursor: Position) => void;
}) {
  const [local] = useState<SparseTurn<Position>>({});
  const walk = turn ?? local;
  const skipped = walk.target === cursor ? (walk.skipped ?? []) : [];
  const cycle = !!next && (next === cursor || skipped.includes(next) || !!prior?.includes(next));
  const pending = !!next && !cycle && skipped.length < 3;
  useVisibleRead(next, pending ? 0 : null, () => {
    if (!next) return;
    walk.skipped = [...skipped, cursor];
    walk.target = next;
    replace(next);
  });
  return { pending, cycle };
}
