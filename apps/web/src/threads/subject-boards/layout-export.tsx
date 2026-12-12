import type { SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { DownloadIcon } from 'lucide-react';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { m } from '../../paraglide/messages.js';

function download(blob: Blob, page: number, count: number) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    link.href = url;
    link.download = count === 1 ? 'rezics.png' : `rezics-${page + 1}-of-${count}.png`;
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function BoardExport({ board, root }: { board: SubjectBoard; root: RefObject<HTMLDivElement | null> }) {
  const [pages, setPages] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const active = useRef<AbortController | null>(null);

  useLayoutEffect(() => {
    setPages(1);
    setError(undefined);
    setBusy(false);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [board]);

  async function save(page: number) {
    const node = root.current;
    if (!node?.isConnected || active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setError(undefined);
    const current = () => active.current === request && root.current === node && node.isConnected;
    try {
      const { exportBoardPng, LoadingPreview, readyToExport } = await import('./layout-png');
      if (!current()) return;
      const ready = await readyToExport(node, request.signal);
      if (!current()) return;
      if (!ready) {
        setError(m.board_layout_export_loading());
        return;
      }
      let changed = false;
      const observer = new MutationObserver(() => {
        changed = true;
      });
      observer.observe(node, { subtree: true, childList: true, characterData: true, attributes: true });
      try {
        const { blob, count } = await exportBoardPng(board, node, page);
        if (!current()) return;
        if (changed) throw new LoadingPreview();
        setPages(count);
        download(blob, page, count);
      } catch (reason) {
        if (!(reason instanceof LoadingPreview)) throw reason;
        if (current()) setError(m.board_layout_export_loading());
      } finally {
        observer.disconnect();
      }
    } catch {
      if (active.current === request) {
        setPages(1);
        setError(m.board_layout_export_failed());
      }
    } finally {
      if (active.current === request) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  return (
    <span className="inline-flex min-w-0 max-w-full flex-wrap items-center gap-1.5 text-sm">
      {pages > 1 ? <span role="status">{m.board_layout_export_pages({ count: pages })}</span> : null}
      {Array.from({ length: pages }, (_, index) => (
        <Button
          type="button"
          key={index}
          size="sm"
          variant="outline"
          disabled={busy}
          className="h-auto min-h-8 max-w-full whitespace-normal wrap-anywhere pointer-coarse:min-h-11"
          onClick={() => void save(index)}
        >
          <DownloadIcon aria-hidden="true" />
          {pages === 1 ? m.board_layout_export_png() : m.board_layout_export_page({ number: index + 1 })}
        </Button>
      ))}
      {busy ? <span role="status">{m.candidate_loading()}</span> : null}
      {error ? (
        <span role="alert" className="basis-full text-destructive">
          {error}
        </span>
      ) : null}
    </span>
  );
}
