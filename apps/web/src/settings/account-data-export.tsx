import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Field, FieldLabel } from '@rezics/ui/shadcn/field';
import { Download } from 'lucide-react';
import { Suspense, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exportCategories, watchPageLimit, type ExportCategory } from './account-export';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { BoundLibraryExport } from './adapters/library-view.tsx';
import { useSettingsShell } from './adapters/shell';
import { withManagedReadDeadline } from './managed-read-deadline';
import { useSettingsLiveness, type SettingsSessionOwner } from './settings-session-owner';

type Status = 'idle' | 'reading' | 'offered' | 'limited' | 'denied' | 'failed' | ExportCategory[];

export function AccountDataExport({ owner }: { owner: SettingsSessionOwner }) {
  const id = useId();
  const ambient = useSettingsAmbient();
  const { downloadLocalBlob } = useSettingsShell();
  const current = useSettingsLiveness(owner.isCurrent);
  const [categories, setCategories] = useState<ExportCategory[]>(['profile', 'preferences']);
  const [status, setStatus] = useState<Status>('idle');
  const [showLibrary, setShowLibrary] = useState(false);
  const active = useRef<AbortController | null>(null);
  useLayoutEffect(() => () => active.current?.abort(), []);
  const labels = {
    profile: m.settings_export_profile(),
    preferences: m.settings_export_preferences(),
    watches: m.settings_export_watches({ limit: watchPageLimit * 20 }),
  };
  const busy = status === 'reading';
  const accountId = owner.subject;
  const csrfToken = owner.credential();

  async function download() {
    if (!accountId || !current() || !downloadLocalBlob || active.current || !categories.length) return;
    const attempt = new AbortController();
    active.current = attempt;
    setStatus('reading');
    try {
      const result = await withManagedReadDeadline(
        async (signal) => {
          const { readAccountExport } = await import('./actions');
          signal.throwIfAborted();
          return owner.guard((token) =>
            readAccountExport({ data: { accountId, categories }, headers: { 'X-CSRF-Token': token }, signal }),
          );
        },
        attempt.signal,
        ambient.timer,
      );
      if (attempt.signal.aborted || !current()) return;
      if (result.state === 'unavailable') return setStatus(result.categories);
      if (result.state === 'denied' || result.accountId !== accountId) return setStatus('denied');
      downloadLocalBlob(new Blob([result.json], { type: 'application/json' }), 'rezics-account.json');
      setStatus(result.limited ? 'limited' : 'offered');
    } catch {
      if (!attempt.signal.aborted && current()) setStatus('failed');
    } finally {
      if (active.current === attempt) active.current = null;
    }
  }

  return (
    <NativeDisclosure
      label={m.settings_export_heading()}
      className="border-t border-border pt-2"
      onToggle={(event) => {
        if (event.currentTarget.open || !active.current) return;
        active.current.abort();
        active.current = null;
        setStatus('idle');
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
                      setStatus('idle');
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
              <Button
                type="button"
                className="ui-control min-w-0 w-full @sm:w-fit"
                disabled={busy || !categories.length}
                aria-busy={busy}
                onClick={() => void download()}
              >
                <Download aria-hidden="true" />
                {m.settings_export_download()}
              </Button>
              <p role="status" className="min-w-0 flex-1 basis-52 text-muted-foreground empty:sr-only">
                {busy && m.library_export_preparing()}
                {(status === 'offered' || status === 'limited') && m.library_export_downloaded()}
                {status === 'limited' && ` ${m.settings_export_limited()}`}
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
        <div className="min-w-0 text-muted-foreground">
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
