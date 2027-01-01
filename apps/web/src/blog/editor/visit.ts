import type { ManagedPage, PageCommandFor } from '@rezics/blog';
import { BlogClientError } from '@rezics/client/blog';
import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getBlogLinks } from '../bridge';
import { type EditorProps, type SavedDraft } from './draft';

type Change = PageCommandFor<'createArticle' | 'saveArticle' | 'publish' | 'withdraw' | 'cancelSchedule'>;
type Pending = { command: Change; key: string; acknowledged: boolean };
type Read = 'inspection' | 'receipt' | 'conflict' | 'unconfirmed';
export type Source = { page: ManagedPage; saved: SavedDraft | null };

export function writable({ page, saved }: Source, subject: string) {
  return (
    page.role === 'owner' ||
    page.role === 'admin' ||
    page.role === 'editor' ||
    (page.role === 'author' && (!saved || saved.article.authorId === subject))
  );
}

export async function loadSource({ api, pageId, articleId }: EditorProps, signal: AbortSignal): Promise<Source> {
  const [managed, saved] = await Promise.all([
    api.read({ op: 'manage', pageId }, signal),
    articleId ? api.read({ op: 'draft', pageId, articleId }, signal) : null,
  ]);
  return { page: managed.page, saved };
}

export function denied(error: unknown) {
  return error instanceof BlogClientError && [401, 403, 404].includes(error.status);
}

/** Keep one immutable attempt across lost acknowledgements. A failed read after a receipt retries only that read. */
export function useVisit(
  props: EditorProps,
  signal: AbortSignal,
  handlers: {
    refresh: (source: Source, reason: Read) => void;
    leave: () => void;
    preview: (selection: SavedDraft) => void;
    close: () => void;
  },
) {
  const { api, subject, pageId, articleId, locale } = props;
  const active = useRef(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [pending, setPending] = useState<Pending | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  function begin(message: string) {
    if (signal.aborted || active.current) return false;
    active.current = true;
    handlers.close();
    setBusy(message);
    setProblem('');
    return true;
  }

  function end() {
    active.current = false;
    if (!signal.aborted) setBusy('');
  }

  async function refresh(reason: Read) {
    const source = await loadSource(props, signal);
    if (signal.aborted) return;
    if (!writable(source, subject)) setUnavailable(true);
    else handlers.refresh(source, reason);
  }

  async function inspect(revisionId?: string) {
    if (pending || !begin(m.studio_workspace_reading_version())) return;
    try {
      if (revisionId && articleId) {
        const selected = await api.read({ op: 'draft', pageId, articleId, revisionId }, signal);
        if (!signal.aborted) handlers.preview(selected);
      } else {
        await refresh('inspection');
      }
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) setUnavailable(true);
      else setProblem(m.own_drafts_unavailable());
    } finally {
      end();
    }
  }

  async function send(command: Change, retry?: Pending) {
    if (
      (pending && pending !== retry) ||
      !begin('draft' in command ? m.studio_workspace_saving() : m.studio_workspace_reviewing())
    )
      return;
    const attempt = retry ?? { command, key: crypto.randomUUID(), acknowledged: false };
    try {
      if (!attempt.acknowledged) {
        const receipt = await api.change(subject, command, attempt.key, signal);
        if (signal.aborted) return;
        if (command.op === 'createArticle' && receipt.articleId) {
          handlers.leave();
          window.location.replace(getBlogLinks(locale).edit(pageId, receipt.articleId));
          return;
        }
        attempt.acknowledged = true;
      }
      await refresh('receipt');
      if (!signal.aborted) setPending(null);
    } catch (error) {
      if (signal.aborted) return;
      if (denied(error)) {
        setUnavailable(true);
        return;
      }
      const status = error instanceof BlogClientError ? error.status : 0;
      const uncertain = !status || status === 408 || status === 429 || status >= 500;
      setPending(attempt.acknowledged || uncertain ? { ...attempt } : null);
      if (attempt.acknowledged) {
        setProblem(m.blog_editor_readback());
        return;
      }
      if (uncertain) {
        setProblem(m.own_drafts_editor_uncertain());
        if (!articleId || status === 429 || (error instanceof BlogClientError && error.failure.retryAfter)) return;
      } else if (status !== 409 && status !== 412) {
        setProblem(m.blog_editor_invalid());
        return;
      }
      // Read the same article and Page rules once. Only the original key can resolve a lost receipt.
      setBusy(m.studio_workspace_reading_version());
      try {
        await nextVisibleRead(signal);
        await refresh(uncertain ? 'unconfirmed' : 'conflict');
      } catch (readError) {
        if (signal.aborted) return;
        if (denied(readError)) setUnavailable(true);
        else if (!uncertain) setProblem(m.own_drafts_unavailable());
      }
    } finally {
      end();
    }
  }
  return {
    busy,
    pending,
    problem,
    unavailable,
    blocked: !!busy || !!pending,
    current: () => !signal.aborted && !active.current && !pending,
    clear: () => setProblem(''),
    inspect,
    send,
  };
}
