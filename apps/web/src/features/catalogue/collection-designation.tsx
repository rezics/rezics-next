import type { CollectionDesignation, DesignationPurpose } from '@rezics/client/collection-designation';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { RadioGroup, RadioGroupItem } from '@rezics/ui/shadcn/radio-group';
import { useEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { getDesignation, saveDesignation, type DesignationTarget } from './collection-designation-actions';

function label(purpose: DesignationPurpose | null): string {
  switch (purpose) {
    case 'collection':
      return m.collection_official_collection();
    case 'album':
      return m.collection_official_album();
    case 'release':
      return m.collection_official_release();
    case 'series':
      return m.collection_official_series();
    case 'playlist':
      return m.collection_official_playlist();
    case 'order':
      return m.collection_official_order();
    case null:
      return m.collection_official_none();
  }
}

type Props = DesignationTarget & { targetRevision: number; csrf: string | null };

/** Only the native answer for this viewer and this exact revision can label a list or offer a change. */
export function CollectionDesignationControl(props: Props) {
  return (
    <Designation
      key={JSON.stringify([getLocale(), props.source, props.id, props.targetRevision, props.viewer, props.csrf])}
      {...props}
    />
  );
}

function Designation({ source, id, targetRevision, viewer, csrf }: Props) {
  const [current, setCurrent] = useState<CollectionDesignation>();
  const [purpose, setPurpose] = useState<DesignationPurpose | null>(null);
  const [pending, setPending] = useState(false);
  const [retryKey, setRetryKey] = useState<string>();
  const [stale, setStale] = useState(false);
  const [saved, setSaved] = useState(false);
  const sending = useRef(false);
  useEffect(() => {
    const controller = new AbortController();
    void getDesignation({ data: { source, id, viewer }, signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted || !result.ok || result.value.targetRevision !== targetRevision) return;
        setCurrent(result.value);
        setPurpose(result.value.designation?.purpose ?? null);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [source, id, targetRevision, viewer]);

  if (stale)
    return (
      <p role="alert" className="text-sm">
        {m.collection_official_stale()}
      </p>
    );
  if (!current) return null;
  const { designation, canManage, purposes, revision } = current;
  const manage = canManage && !!viewer && !!csrf;
  if (!manage && !designation) return null;

  async function save() {
    if (sending.current || !csrf || !manage || (purpose && !purposes.includes(purpose))) return;
    sending.current = true;
    setPending(true);
    const key = retryKey ?? crypto.randomUUID();
    try {
      const result = await saveDesignation({
        headers: { 'X-CSRF-Token': csrf },
        data: { source, id, viewer, key, change: { targetRevision, revision, purpose } },
      });
      if (result.ok && result.value.targetRevision === targetRevision) {
        setSaved(true);
        setCurrent(result.value);
        setPurpose(result.value.designation?.purpose ?? null);
        setRetryKey(undefined);
      } else if (
        !result.ok &&
        (result.status === 0 || result.status >= 500 || result.status === 409 || result.status === 429)
      ) {
        setRetryKey(key);
      } else {
        setStale(true);
      }
    } catch {
      setRetryKey(key);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  return (
    <div data-collection-designation className="min-w-0 text-sm wrap-anywhere">
      {designation && !retryKey && (
        <p role="status">
          <strong>{label(designation.purpose)}</strong>
          {' · '}
          <bdi>{designation.issuer.kind === 'global' ? m.collection_official_global() : designation.issuer.label}</bdi>
        </p>
      )}
      {saved && !designation && !retryKey && <p role="status">{m.collection_official_none()}</p>}
      {manage && (
        <details>
          <NativeDisclosureSummary className="cursor-pointer font-medium">
            {m.collection_official_manage()}
          </NativeDisclosureSummary>
          <div className="max-w-prose space-y-2 py-2">
            <p className="text-muted-foreground">{m.collection_official_help()}</p>
            <RadioGroup
              aria-label={m.collection_official_manage()}
              disabled={pending || !!retryKey}
              value={purpose ?? 'none'}
              onValueChange={(value) => setPurpose(purposes.find((item) => item === value) ?? null)}
              className="flex flex-wrap gap-x-4 gap-y-1"
            >
              {[null, ...purposes].map((item) => (
                <label key={item ?? 'none'} className="ui-touch-target inline-flex items-center gap-2">
                  <RadioGroupItem value={item ?? 'none'} />
                  {label(item)}
                </label>
              ))}
            </RadioGroup>
            {retryKey && <p role="alert">{m.error_message()}</p>}
            <Button
              type="button"
              disabled={pending || purpose === (designation?.purpose ?? null)}
              onClick={() => void save()}
            >
              {retryKey ? m.status_retry() : m.library_entry_management_save()}
            </Button>
          </div>
        </details>
      )}
    </div>
  );
}
