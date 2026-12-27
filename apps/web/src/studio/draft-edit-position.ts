import type { EditorEditPosition, EditorEditPositionRestorer } from '@rezics/editor';
import { useCallback, useEffect, useRef, useState } from 'react';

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
export function useDraftEditPosition(scope: DraftEditPositionScope | null, isCurrent: () => boolean) {
  const key = scope === null ? null : storageKey(scope);
  const latest = useRef({ key, isCurrent });
  latest.current = { key, isCurrent };
  const mounted = useRef(false);
  const restoreRef = useRef<EditorEditPositionRestorer | null>(null);
  const [available, setAvailable] = useState<string | null>(null);
  const known = useRef<string | null>(null);

  const showPosition = useCallback((next: string | null) => {
    if (known.current === next) return;
    known.current = next;
    setAvailable(next);
  }, []);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    if (!key) return;
    let current = true;
    // The workspace connects its native visit in the same effect pass.
    queueMicrotask(() => {
      if (current && mounted.current && latest.current.key === key && latest.current.isCurrent())
        showPosition(readPosition(key) ? key : null);
    });
    return () => {
      current = false;
    };
  }, [key, showPosition]);

  const admitted = () => mounted.current && latest.current.key === key && isCurrent() && latest.current.isCurrent();
  return {
    hasPosition: key !== null && available === key,
    restoreRef,
    record(position: EditorEditPosition) {
      if (key === null || !admitted() || !validPosition(position)) return;
      try {
        window.localStorage.setItem(key, JSON.stringify({ blockId: position.blockId, offset: position.offset }));
        showPosition(key);
      } catch {
        // A disabled or full storage must never interrupt the working editor.
      }
    },
    resume(): boolean {
      if (key === null || !admitted() || !restoreRef.current) return false;
      const position = readPosition(key);
      if (!position) {
        showPosition(null);
        return false;
      }
      return restoreRef.current(position);
    },
  };
}
