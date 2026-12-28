import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { ImportFileField } from '../features/import-review/file-field';
import { useEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { readLauncherFile, type Review } from './launcher-file';
import { LauncherReview } from './launcher-review';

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
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  async function review() {
    if (!file || controller.current || props.disabled) return;
    const request = new AbortController();
    controller.current = request;
    setPending(true);
    try {
      const value = await readLauncherFile(file, request.signal);
      if (!request.signal.aborted) setResult(value);
    } catch {
      if (!request.signal.aborted) setResult('error');
    } finally {
      if (!request.signal.aborted) setPending(false);
      controller.current = null;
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
        {file && typeof result === 'object' ? (
          <LauncherReview
            {...props}
            review={result}
            name={file.name}
            close={() => {
              setResult(undefined);
              setFile(undefined);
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
              onChange={(event) => {
                setFile(event.target.files?.[0]);
                setResult(undefined);
              }}
            />
            {file && (
              <Button
                type="button"
                className="ui-control"
                disabled={pending || props.disabled}
                onClick={() => void review()}
              >
                {pending ? m.candidate_loading() : m.library_import_review()}
              </Button>
            )}
            {result && (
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
