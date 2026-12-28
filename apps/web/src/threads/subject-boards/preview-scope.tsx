import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { RichTextEditorProps } from '@rezics/editor';
import { browserSessionOwner } from '../../reader/lifetime/index';
import { replyImageLimit } from '../upload-vocabulary';
import { lookupSubjectPreviews, previewSubjectsLimit, type SubjectPreviewRecord } from '../../subject/preview-lookup';
import { getLocale } from '../../paraglide/runtime.js';

export type PreviewUploader = RichTextEditorProps['upload'];

// A single batch for siblings mounted in the same commit. Concealed nodes are never scanned in advance.
class PreviewBatch {
  private images = new Map<string, string>();
  retain = (id: string, file: File) => {
    if (this.images.has(id)) return;
    if (this.images.size >= 2 * replyImageLimit) {
      const first = this.images.keys().next().value!;
      URL.revokeObjectURL(this.images.get(first)!);
      this.images.delete(first);
    }
    this.images.set(id, URL.createObjectURL(file));
  };
  image = (id: string) => this.images.get(id);
  private listeners = new Set<() => void>();
  private requests = new Set<AbortController>();
  private wanted = new Set<string>();
  private queued = new Set<string>();
  private records = new Map<string, SubjectPreviewRecord | null>();
  private failed = new Set<string>();
  private revision = 0;
  snapshot = () => this.revision;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  get = (id?: string) => (id ? this.records.get(id) : undefined);
  error = (id: string) => this.failed.has(id);
  request(ids: readonly string[]) {
    for (const id of ids) {
      if (this.wanted.has(id)) continue;
      this.wanted.add(id);
      this.queued.add(id);
      if (this.queued.size === 1) queueMicrotask(() => void this.flush());
    }
  }
  retry(ids: readonly string[]) {
    const failed = ids.filter(this.error);
    for (const id of failed) this.wanted.delete(id);
    this.request(failed);
  }
  private async flush() {
    if (!this.queued.size) return;
    const ids = [...this.queued];
    this.queued.clear();
    const controller = new AbortController();
    this.requests.add(controller);
    try {
      // Two pages at a time. A transport failure in one page leaves its neighbours readable.
      for (let i = 0; i < ids.length && !controller.signal.aborted; i += 2 * previewSubjectsLimit) {
        const next = i + previewSubjectsLimit;
        const pages = [ids.slice(i, next), ids.slice(next, next + previewSubjectsLimit)].filter((page) => page.length);
        const results = await Promise.allSettled(pages.map((page) => lookupSubjectPreviews(page, controller.signal)));
        if (controller.signal.aborted) return;
        results.forEach((result, index) => {
          for (const id of pages[index]!) {
            if (result.status === 'fulfilled') {
              this.failed.delete(id);
              this.records.set(id, result.value.get(id) ?? null);
            } else {
              this.failed.add(id);
              this.records.set(id, null);
            }
          }
        });
        this.revision++;
        for (const listener of this.listeners) listener();
      }
    } finally {
      this.requests.delete(controller);
    }
  }
  dispose() {
    for (const controller of this.requests) controller.abort();
    for (const url of this.images.values()) URL.revokeObjectURL(url);
    this.images.clear();
    this.wanted.clear();
    this.queued.clear();
    this.records.clear();
    this.failed.clear();
  }
}

const Scope = createContext<PreviewBatch | null>(null);
export function PreviewScope({ children, identity }: { children: ReactNode; identity?: unknown }) {
  const locale = getLocale();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const batch = useMemo(() => new PreviewBatch(), [identity, locale, owner.revision]);
  useEffect(() => () => batch.dispose(), [batch]);
  return <Scope.Provider value={batch}>{children}</Scope.Provider>;
}

export function usePreviews(ids: readonly string[]) {
  const parent = useContext(Scope);
  const batch = useMemo(() => parent ?? new PreviewBatch(), [parent]);
  useSyncExternalStore(batch.subscribe, batch.snapshot, batch.snapshot);
  useEffect(
    () => () => {
      if (!parent) batch.dispose();
    },
    [parent, batch],
  );
  useEffect(() => {
    batch.request(ids);
  }, [batch, ids]);
  // A retry belongs to the requesting surface. Other failed entries can be concealed by now.
  return { get: batch.get, error: batch.error, retry: () => batch.retry(ids) };
}

export function useRetainedImage(id?: string) {
  const batch = useContext(Scope);
  return id ? batch?.image(id) : undefined;
}
export function useRetainImage() {
  return useContext(Scope)?.retain;
}
