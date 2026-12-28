import { isFicDraft, type FicItem, type FicDraft, type FicPage } from '@rezics/operations/fic';
import { Button } from '@rezics/ui/shadcn/button';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { getLocale } from '../../paraglide/runtime.js';
import { VisitedPageNavigation } from '../../search/visited-page-navigation';
import { advanceTrail, startTrail, type PageMove } from '../../search/visited-pages';
import { ficCopy } from './copy';
import { readCopy } from './read-copy';
import { FicError, type FicEdit, type FicFailure, type FicShelf } from './shelf';

export const control = 'ui-control h-auto max-w-full py-2 whitespace-normal wrap-anywhere';
export const FicVisit = createContext<{
  shelf: FicShelf;
  viewer: string | null;
  open: (item: FicItem) => void;
  openPost: (id: string, version?: string) => void;
  group: (realm?: string) => void;
  savedShelf: () => void;
  active: boolean;
  version?: string | undefined;
  rememberVersion: (id: string) => void;
  refresh: () => void;
} | null>(null);

export function useFic() {
  const context = useContext(FicVisit);
  if (!context) throw new Error('A Fic visit is required');
  return context;
}

export function message(error: unknown) {
  return readCopy[getLocale()][error instanceof FicError ? error.code : 'unavailable'];
}

type Intent = { item?: FicItem | undefined; draft: FicDraft } | { item: FicItem; draft: null };

/** A lost response retries with the original key. A confirmed receipt never replays the write to retry a read. */
export function useFicEdit() {
  const { shelf, refresh } = useFic();
  const pending = useRef(false);
  const intent = useRef<{ identity: string; edit: FicEdit } | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FicFailure>();
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function save(change: Intent, after: (id: string) => void) {
    if (pending.current || !shelf.isCurrent()) return;
    const { item, draft } = change;
    if (draft && !isFicDraft(draft)) {
      setFailure('invalid');
      return;
    }
    const identity = JSON.stringify([item?.id, item?.revision, draft]);
    if (intent.current?.identity !== identity) {
      const key = crypto.randomUUID();
      const edit: FicEdit =
        change.draft === null
          ? { kind: 'remove', key, id: change.item.id, revision: change.item.revision }
          : item
            ? { kind: 'update', id: item.id, revision: item.revision, key, draft: change.draft }
            : { kind: 'create', key, draft: change.draft };
      intent.current = { identity, edit };
    }
    pending.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const result = await shelf.commit(intent.current.edit);
      if (!shelf.isCurrent()) return;
      intent.current = undefined;
      refresh();
      if (mounted.current) after(result.id);
    } catch (error) {
      if (mounted.current && shelf.isCurrent()) setFailure(error instanceof FicError ? error.code : 'unknown');
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return { save, busy, failure, issue: failure ? readCopy[getLocale()][failure] : null };
}

type RecordRead = { shelf: FicShelf; id: string; item?: FicItem; error?: string };

export function useFicVersion(id: string | undefined) {
  const { shelf } = useFic();
  const [result, setResult] = useState<RecordRead>();
  useEffect(() => {
    let stale = false;
    if (!id || !shelf.isCurrent()) return;
    setResult(undefined);
    void shelf
      .get(id)
      .then((item) => {
        if (!stale && shelf.isCurrent()) setResult({ shelf, id, item });
      })
      .catch((error) => {
        if (!stale && shelf.isCurrent()) setResult({ shelf, id, error: message(error) });
      });
    return () => {
      stale = true;
    };
  }, [shelf, id]);
  return result?.shelf === shelf && result.id === id && shelf.isCurrent() ? result : undefined;
}

function firstPage() {
  return { cursor: undefined as string | undefined, trail: startTrail(undefined) };
}
export function useFicWindow(postId?: string, limit = 20) {
  const { shelf } = useFic();
  const [{ trail, cursor }, move] = useState(firstPage);
  const [retry, reset] = useState(0);
  const [answer, setAnswer] = useState<{
    shelf: FicShelf;
    cursor: string | undefined;
    postId: string | undefined;
    page?: FicPage;
    error?: string;
  }>();
  const active = answer?.shelf === shelf && answer.cursor === cursor && answer.postId === postId ? answer : undefined;
  useEffect(() => {
    let retired = false;
    const view = { shelf, cursor, postId };
    if (!shelf.isCurrent()) return;
    setAnswer(undefined);
    void shelf
      .list({ limit, ...(cursor ? { cursor } : {}), ...(postId ? { postId } : {}) })
      .then((page) => {
        if (!retired && shelf.isCurrent()) setAnswer({ ...view, page });
      })
      .catch((error) => {
        if (!retired && shelf.isCurrent()) setAnswer({ ...view, error: message(error) });
      });
    return () => {
      retired = true;
    };
  }, [shelf, cursor, postId, limit, retry]);
  return {
    page: active?.page,
    error: active?.error,
    retry: () => reset((turn) => turn + 1),
    first: () => move(firstPage()),
    cursor,
    trail,
    onSelect: (target: string | undefined, movement: PageMove) => {
      if (shelf.isCurrent()) move({ cursor: target, trail: advanceTrail(trail, cursor, target, movement) });
    },
  };
}

export function WindowActions({ page }: { page: ReturnType<typeof useFicWindow> }) {
  const text = ficCopy[getLocale()];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {page.error && (
        <>
          <p className="w-full text-destructive" role="alert">
            {page.error}
          </p>
          <Button type="button" className={control} variant="outline" onClick={page.retry}>
            {text.retry}
          </Button>
        </>
      )}
      {!page.error && !page.page && (
        <p role="status" className="text-muted-foreground">
          {readCopy[getLocale()].loading}
        </p>
      )}
      <VisitedPageNavigation
        current={page.cursor}
        offered={page.page?.next}
        section={readCopy[getLocale()].all}
        trail={page.trail}
        locale={getLocale()}
        onSelect={page.onSelect}
        busy={!page.error && !page.page}
      />
    </div>
  );
}
