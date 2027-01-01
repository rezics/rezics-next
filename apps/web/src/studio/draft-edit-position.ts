import type { EditorEditPosition, EditorEditPositionRestorer } from '@rezics/editor';
import { useCallback, useLayoutEffect, useRef } from 'react';

export type DraftEditPositionScope =
  | Readonly<{ accountId: string; postId: string }>
  | Readonly<{ accountId: string; authnEpoch: number; catalogueId: string; documentId: string }>;

export function writingDeviceKey(scope: DraftEditPositionScope): string {
  return JSON.stringify(
    'postId' in scope
      ? [scope.accountId, scope.postId]
      : [scope.accountId, scope.authnEpoch, scope.catalogueId, scope.documentId],
  );
}

function storageKey(scope: DraftEditPositionScope): string {
  return `rezics.studio.edit-position.v1:${writingDeviceKey(scope)}`;
}

function validPosition(position: unknown): position is EditorEditPosition {
  return (
    typeof position === 'object' &&
    position !== null &&
    Object.keys(position).length === 2 &&
    'blockId' in position &&
    typeof position.blockId === 'string' &&
    position.blockId.length > 0 &&
    [...position.blockId].length <= 256 &&
    'offset' in position &&
    typeof position.offset === 'number' &&
    Number.isSafeInteger(position.offset) &&
    position.offset >= 0
  );
}

function readPosition(key: string): EditorEditPosition | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === null || raw.length > 4096) return null;
    const position: unknown = JSON.parse(raw);
    return validPosition(position) ? position : null;
  } catch {
    return null;
  }
}

/** One device-local caret per admitted account and document, with no draft bytes or revision data. */
export function useDraftEditPosition(
  scope: DraftEditPositionScope | null,
  isCurrent: () => boolean,
  canResume: () => boolean,
) {
  const key = scope === null ? null : storageKey(scope);
  const latest = useRef({ key, isCurrent, canResume });
  const restoreRef = useRef<EditorEditPositionRestorer | null>(null);
  const opening = useRef<{ key: string; position: EditorEditPosition; stop: () => void } | null>(null);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    latest.current = { key, isCurrent, canResume };
  });
  useLayoutEffect(() => {
    mounted.current = true;
    const position = key && latest.current.isCurrent() ? readPosition(key) : null;
    const input = new AbortController();
    const stop = () => {
      input.abort();
      opening.current = null;
    };
    if (position && key) {
      opening.current = { key, position, stop };
      for (const action of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'pagehide'])
        window.addEventListener(action, stop, { signal: input.signal, capture: true, passive: true });
    }
    return () => {
      mounted.current = false;
      stop();
    };
  }, [key]);

  // The editor exposes its handle before the editable DOM is ready, then again for the mounted view.
  const attach = useCallback(
    (restore: EditorEditPositionRestorer | null) => {
      restoreRef.current = restore;
      if (!restore || !key) return;
      const frame = requestAnimationFrame(() => {
        const pending = opening.current;
        const live = latest.current;
        if (!pending || pending.key !== key || live.key !== key || !mounted.current || restoreRef.current !== restore)
          return;
        if (
          !live.isCurrent() ||
          !live.canResume() ||
          document.visibilityState === 'hidden' ||
          document.activeElement?.matches('input, textarea, select, [contenteditable="true"]')
        )
          return pending.stop();
        if (restore(pending.position)) pending.stop();
      });
      return () => {
        cancelAnimationFrame(frame);
        if (restoreRef.current === restore) restoreRef.current = null;
      };
    },
    [key],
  );

  return {
    restoreRef,
    attach,
    record(position: EditorEditPosition) {
      if (!key || !mounted.current || latest.current.key !== key || !isCurrent() || !latest.current.isCurrent()) return;
      opening.current?.stop();
      if (!validPosition(position)) return;
      try {
        window.localStorage.setItem(key, JSON.stringify({ blockId: position.blockId, offset: position.offset }));
      } catch {
        // A disabled or full storage must never interrupt the working editor.
      }
    },
  };
}
