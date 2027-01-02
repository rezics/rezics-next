import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ImportFileField } from '../features/import-review/file-field';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { readLauncherFile, runCount, type Review } from './launcher-file';
import { LauncherReview, Omissions } from './launcher-review';

export type ImportProps = {
  viewer: string;
  csrfToken: string;
  disabled: boolean;
  stale: boolean;
  reload: () => Promise<void>;
};

export function LauncherImport(props: ImportProps) {
  const [file, setFile] = useState<File>();
  const [result, setResult] = useState<Review | 'header' | 'limit' | 'error'>();
  const [pending, setPending] = useState(false);
  const [lookup, admit] = useState(false);
  const [digest, setDigest] = useState('');
  const [received, setReceived] = useState(false);
  // Remember only verified files while this private importer stays mounted.
  const receipts = useRef(new Set<string>());
  useEffect(() => {
    receipts.current.clear();
    setReceived(false);
  }, [props.viewer, props.csrfToken]);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function review(file: File | undefined) {
    if (props.disabled) return;
    controller.current?.abort();
    setReceived(false);
    setFile(file);
    setResult(undefined);
    admit(false);
    if (!file) {
      setPending(false);
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    try {
      const value = await readLauncherFile(file, request.signal);
      if (request.signal.aborted) return;
      if (typeof value === 'object') {
        const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
        if (request.signal.aborted) return;
        const key = Array.from(new Uint8Array(bytes)).join('.');
        setDigest(key);
        setReceived(receipts.current.has(key));
      }
      setResult(value);
    } catch {
      if (!request.signal.aborted) setResult('error');
    } finally {
      if (!request.signal.aborted) setPending(false);
      if (controller.current === request) controller.current = null;
    }
  }
  const input = useRef<HTMLDivElement>(null);
  async function reloadTimeline(button: HTMLButtonElement) {
    await props.reload();
    requestAnimationFrame(() => {
      if (!button.isConnected && document.activeElement === document.body) {
        input.current?.querySelector<HTMLElement>('h2, input')?.focus();
      }
    });
  }
  return (
    <details className="space-y-3 border-t border-border pt-3">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center font-medium">
        {m.footprint_import_launcher()}
      </NativeDisclosureSummary>
      {props.stale && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p role="alert">{m.footprint_run_stale()}</p>
          <Button
            type="button"
            variant="outline"
            className="ui-control"
            disabled={props.disabled}
            onClick={(event) => void reloadTimeline(event.currentTarget)}
          >
            {m.footprint_run_refresh()}
          </Button>
        </div>
      )}
      <div ref={input}>
        {file && lookup && typeof result === 'object' ? (
          <LauncherReview
            {...props}
            review={result}
            name={file.name}
            onVerified={() => receipts.current.add(digest)}
            close={() => {
              setResult(undefined);
              setFile(undefined);
              setReceived(false);
              requestAnimationFrame(() => input.current?.querySelector('input')?.focus());
            }}
          />
        ) : (
          <div className="space-y-3">
            <ImportFileField
              label={m.footprint_choose_export()}
              accept=".jsonl,application/x-ndjson"
              guidance={m.footprint_run_guide()}
              disabled={pending || props.disabled}
              onChange={(event) => void review(event.target.files?.[0])}
            />
            <p className="text-sm text-muted-foreground">{m.footprint_volume_files()}</p>
            {received && <p role="status">{m.footprint_volume_received()}</p>}
            {pending && <p role="status">{m.candidate_loading()}</p>}
            {file && typeof result === 'object' && (
              <>
                <p role="status">
                  {m.footprint_run_titles({ count: result.groups.size })} ·{' '}
                  {m.footprint_run_count({ count: runCount(result) })}
                </p>
                <Omissions key={digest} skipped={result.skipped} />
                {result.groups.size > 0 && (
                  <Button
                    type="button"
                    className="ui-control"
                    disabled={pending || props.disabled}
                    onClick={() => admit(true)}
                  >
                    {m.footprint_lookup_titles()}
                  </Button>
                )}
              </>
            )}
            {typeof result === 'string' && (
              <p role="alert" className="text-sm text-destructive">
                {result === 'header'
                  ? m.footprint_run_header()
                  : result === 'limit'
                    ? m.footprint_run_limit()
                    : m.footprint_run_read()}
              </p>
            )}
          </div>
        )}
      </div>
    </details>
  );
}
