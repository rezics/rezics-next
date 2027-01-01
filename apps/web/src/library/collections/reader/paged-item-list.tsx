import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../../../paraglide/messages.js';
import { downloadLocalBlob } from '../../../shell/local-download';
import type { CollectionPublicContext } from './collection-public-document';
import type { CollectionExportCapture } from './collection-export-request';
import { BuiltinPreparation, type BuiltinWindow } from './collection-export-pages';

type ReadWindow = (
  capture: CollectionExportCapture,
  cursor: string | null,
  locale: CollectionPublicContext['locale'],
  signal: AbortSignal,
) => Promise<BuiltinWindow>;
const nativeWindow: ReadWindow = async (capture, cursor, locale, signal) => {
  const { readPagedCollectionExport } = await import('./collection-export-read');
  signal.throwIfAborted();
  return readPagedCollectionExport({ data: { capture, cursor, locale }, signal });
};

export function PagedItemList({
  capture,
  locale,
  read = nativeWindow,
}: {
  capture: CollectionExportCapture;
  locale: CollectionPublicContext['locale'];
  read?: ReadWindow;
}) {
  const assembly = useRef<BuiltinPreparation | null>(null);
  const attempt = useRef<AbortController | null>(null);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ReturnType<BuiltinPreparation['progress']> | null>(null);
  const [notice, setNotice] = useState('');
  const options = { locale };

  function retire() {
    attempt.current?.abort();
    attempt.current = null;
    assembly.current = null;
  }
  useLayoutEffect(() => retire, []);
  function discard(message: string) {
    retire();
    setProgress(null);
    setRunning(false);
    setNotice(message);
  }
  function pause(message: string) {
    attempt.current?.abort();
    attempt.current = null;
    assembly.current?.pause();
    setProgress(assembly.current?.progress() ?? null);
    setRunning(false);
    setNotice(message);
  }

  async function start() {
    if (attempt.current) return;
    const operation = new AbortController();
    attempt.current = operation;
    const prepared = (assembly.current ??= new BuiltinPreparation());
    setNotice('');
    setRunning(true);
    setProgress(prepared.progress());
    try {
      while (!operation.signal.aborted) {
        const page = await read(capture, prepared.cursor, locale, operation.signal);
        if (operation.signal.aborted) return;
        if (page.state === 'unavailable') return pause(m.library_collection_export_dynamic_interrupted({}, options));
        if (page.state !== 'page') return discard(m.library_collection_export_dynamic_changed({}, options));
        const outcome = prepared.accept(page);
        if (outcome === 'changed') return discard(m.library_collection_export_dynamic_changed({}, options));
        if (outcome === 'limit') return discard(m.library_export_limit({}, options));
        setProgress(prepared.progress());
        if (outcome === 'complete') {
          const filename = 'collection-' + capture.id.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80) + '.jsonld';
          try {
            downloadLocalBlob(prepared.file(), filename);
            discard(m.library_collection_export_downloaded({}, options));
          } catch {
            pause(m.library_export_save_failed({}, options));
          }
          return;
        }
      }
    } catch {
      if (!operation.signal.aborted) pause(m.library_collection_export_dynamic_interrupted({}, options));
    }
  }

  return (
    <div
      className="max-w-prose space-y-2 text-sm"
      role="group"
      aria-label={m.library_collection_export_dynamic({}, options)}
    >
      <p className="text-muted-foreground">
        {m.library_collection_export_dynamic_note({}, options)} {m.library_collection_export_dynamic_pages({}, options)}
      </p>
      <div role="status" aria-live="polite" aria-atomic="true">
        {progress ? (
          <p className="tabular-nums">
            {progress.checking
              ? m.library_collection_export_dynamic_check({ checked: progress.checked, pages: progress.pages }, options)
              : m.library_export_progress({ records: progress.records, pages: progress.pages }, options)}
          </p>
        ) : null}
        {notice ? <p>{notice}</p> : null}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          className="ui-control"
          variant="outline"
          onClick={() => (running ? pause(m.library_export_paused({}, options)) : void start())}
        >
          {running
            ? m.library_portrait_pause({}, options)
            : progress
              ? m.library_portrait_resume({}, options)
              : m.library_collection_export_download({}, options)}
        </Button>
        {progress ? (
          <Button
            type="button"
            className="ui-control"
            variant="outline"
            onClick={() => discard(m.library_export_cancelled({}, options))}
          >
            {m.library_collection_cancel({}, options)}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
