import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { ChevronDown, Download } from 'lucide-react';
import { Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import {
  exportCategories,
  watchesPerFile,
  type AccountExportRequest,
  type ExportCategory,
  type WatchContinuation,
} from './account-export';
import { accountDataHref } from './account-safety-links';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { BoundLibraryExport } from './adapters/library-view.tsx';
import { useSettingsShell } from './adapters/shell';
import { withManagedReadDeadline } from './managed-read-deadline';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';

type FileOffer = { blob: Blob; filename: string; part: number | null };
type Status =
  | 'ready'
  | 'idle'
  | 'reading'
  | 'offered'
  | 'complete'
  | 'invalid'
  | 'denied'
  | 'failed'
  | ExportCategory[];

export function AccountDataExport({
  owner,
  securityHref,
}: {
  owner: SettingsSessionOwner;
  securityHref: string | null;
}) {
  const authData = accountDataHref(securityHref);
  const id = useId();
  const ambient = useSettingsAmbient();
  const { downloadLocalBlob } = useSettingsShell();
  const current = useSettingsLiveness(owner.isCurrent);
  const [categories, setCategories] = useState<ExportCategory[]>(['profile', 'preferences']);
  const [status, setStatus] = useState<Status>('idle');
  const [next, setNext] = useState<WatchContinuation | null>(null);
  const [file, setFile] = useState<FileOffer | null>(null);
  const [showLibrary, setShowLibrary] = useState(false);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const labels = {
    profile: m.settings_export_profile(),
    preferences: m.settings_export_preferences(),
    watches: m.settings_export_watches({ limit: watchesPerFile }),
  };
  const busy = status === 'reading';
  const accountId = owner.subject;
  const csrfToken = owner.credential();

  function reset() {
    active.current?.abort();
    active.current = null;
    setFile(null);
    setStatus('idle');
    setNext(null);
  }

  // Keep this part available across a cancelled native dialog. The browser cannot confirm a disk write.
  function save() {
    if (!file || !current() || !downloadLocalBlob || active.current) return;
    try {
      downloadLocalBlob(file.blob, file.filename);
      setStatus(file.part !== null && !next ? 'complete' : 'offered');
    } catch {
      setStatus('failed');
    }
  }

  async function prepare() {
    if (!accountId || !current() || !downloadLocalBlob || active.current || !categories.length) return;
    const data: AccountExportRequest = next
      ? { accountId, categories: ['watches'], continuation: next }
      : { accountId, categories };
    const attempt = new AbortController();
    active.current = attempt;
    setFile(null);
    setStatus('reading');
    try {
      const result = await withManagedReadDeadline(
        async (signal) => {
          const { readAccountExport } = await import('./actions');
          signal.throwIfAborted();
          return owner.guard((token) => readAccountExport({ data, headers: { 'X-CSRF-Token': token }, signal }));
        },
        attempt.signal,
        ambient.timer,
      );
      if (attempt.signal.aborted || !current()) return;
      if (result.state === 'unavailable') return setStatus(next ? 'failed' : result.categories);
      if (result.state === 'invalid_cursor') {
        setNext(null);
        return setStatus('invalid');
      }
      if (result.state === 'denied' || result.accountId !== accountId) {
        setNext(null);
        return setStatus('denied');
      }
      const part = data.categories.includes('watches') ? (next?.part ?? 1) : null;
      const filename = part === null ? 'rezics-account.json' : `rezics-account-part-${part}.json`;
      setFile({ blob: new Blob([result.json], { type: 'application/json' }), filename, part });
      setNext(result.next);
      setStatus('ready');
    } catch {
      if (!attempt.signal.aborted && current()) setStatus('failed');
    } finally {
      if (active.current === attempt) active.current = null;
    }
  }

  return (
    <NativeDisclosure
      label={
        <>
          <Download aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          {m.settings_export_heading()}
          <ChevronDown aria-hidden="true" className="ms-auto size-4 shrink-0 group-open/disclosure:rotate-180" />
        </>
      }
      className="border-t pt-2 [&>summary]:flex [&>summary]:min-h-11 [&>summary]:items-center [&>summary]:gap-2"
      onToggle={(event) => {
        if (!event.currentTarget.open) reset();
      }}
    >
      <div className="grid min-w-0 gap-4">
        {accountId && csrfToken && downloadLocalBlob ? (
          <>
            <fieldset className="grid min-w-0 gap-1">
              <legend className="mb-2 text-muted-foreground">{m.settings_export_choose()}</legend>
              {exportCategories.map((category) => (
                <Field key={category} orientation="horizontal">
                  <Checkbox
                    id={id + category}
                    checked={categories.includes(category)}
                    disabled={busy}
                    onCheckedChange={(checked) => {
                      reset();
                      setCategories((values) =>
                        exportCategories.filter((key) => (key === category ? checked : values.includes(key))),
                      );
                    }}
                  />
                  <FieldLabel className="ui-control min-w-0 wrap-anywhere" htmlFor={id + category}>
                    {labels[category]}
                  </FieldLabel>
                </Field>
              ))}
            </fieldset>
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              {file && (
                <Button
                  type="button"
                  className="ui-control h-auto min-w-0 whitespace-normal wrap-anywhere"
                  onClick={save}
                >
                  <Download aria-hidden="true" />
                  {m.settings_export_save({ filename: file.filename })}
                </Button>
              )}
              {(!file || (status === 'offered' && next)) && (
                <Button
                  type="button"
                  className="ui-control w-full min-w-0 whitespace-normal @sm:w-fit"
                  disabled={busy || status === 'denied' || !categories.length}
                  aria-busy={busy}
                  onClick={() => void prepare()}
                >
                  {next
                    ? status === 'failed'
                      ? m.settings_export_retry({ part: next.part })
                      : m.settings_export_next({ part: next.part })
                    : status === 'invalid'
                      ? m.settings_export_restart()
                      : m.settings_export_download()}
                </Button>
              )}
              {(file || next) && (
                <Button type="button" variant="outline" className="ui-control" disabled={busy} onClick={reset}>
                  {m.settings_export_restart()}
                </Button>
              )}
              <p role="status" className="min-w-0 flex-1 basis-52 text-muted-foreground empty:sr-only">
                {busy && m.library_export_preparing()}
                {(status === 'offered' || status === 'complete') && m.settings_export_verify()}
                {status === 'offered' && next && ` ${m.settings_export_limited()}`}
                {status === 'complete' && ` ${m.settings_export_complete()}`}
                {status === 'invalid' && m.settings_export_invalid()}
                {status === 'denied' && m.settings_export_denied()}
                {status === 'failed' && m.settings_export_failed()}
                {Array.isArray(status) &&
                  m.settings_export_unavailable({
                    categories: new Intl.ListFormat(getLocale()).format(status.map((category) => labels[category])),
                  })}
              </p>
            </div>
            <NativeDisclosure
              label={m.settings_export_library()}
              className="border-t"
              onToggle={(event) => {
                if (event.currentTarget.open) setShowLibrary(true);
              }}
            >
              {showLibrary && (
                <Suspense fallback={<p role="status">{m.library_export_preparing()}</p>}>
                  <BoundLibraryExport accountId={accountId} csrfToken={csrfToken} />
                </Suspense>
              )}
            </NativeDisclosure>
          </>
        ) : (
          <p>{m.settings_export_denied()}</p>
        )}
        <div className="grid min-w-0 justify-items-start gap-1 text-muted-foreground">
          {authData && (
            <a
              href={authData}
              rel="noreferrer"
              referrerPolicy="no-referrer"
              className="ui-control inline-flex items-center rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
            >
              {m.settings_export_auth()}
            </a>
          )}
          <p>{m.settings_export_scope()}</p>
          <a
            href="/auth/privacy-contact"
            referrerPolicy="no-referrer"
            className="ui-control inline-flex items-center rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
          >
            {m.shell_privacy_contact()}
          </a>
        </div>
      </div>
    </NativeDisclosure>
  );
}
