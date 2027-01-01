import { useVisibleRead } from '@rezics/ui/hooks/use-visible-read';
import { withManagedReadDeadline } from './managed-read-deadline';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { recordHref } from '../library/record-links';
import { getLocale } from '../paraglide/runtime.js';
import { SettingsSessionContext } from './settings-session-owner';
import { useQueryClient } from '@tanstack/react-query';
import {
  ContentSection,
  ContentSectionBody,
  ContentSectionDescription,
  ContentSectionHeader,
  ContentSectionTitle,
} from '@rezics/ui/content-section';
import { Button } from '@rezics/ui/shadcn/button';
import {
  RecordAudienceField,
  audienceLabel,
  defaultAudienceQuery,
  followAudienceHelp,
  type AudienceDefaults,
  type RecordAction,
} from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import {
  preferenceRetryDeadline,
  usePreferenceRetry,
  type PreferenceChange,
  type ReadingPreferences,
} from './preferences';
import type { ReadingIO } from './reading-preferences';
import { useSettingsNavigationDraft } from './ports/navigation-draft';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';
import { RecordReviewNavigation } from './privacy-navigation';

function changedAudiences(before: ReadingPreferences, current: ReadingPreferences, edits: AudienceDefaults) {
  return (Object.keys(edits) as RecordAction[]).some(
    (kind) =>
      (before.shelf?.recordAudiences?.[kind] ?? 'private') !== (current.shelf?.recordAudiences?.[kind] ?? 'private'),
  );
}

/** Save only edited defaults. Publishing previous records always takes a separate action. */
export function RecordDefaults({
  initial,
  active = true,
  version = initial.version,
  io,
  onVersionChange,
  enabled,
}: {
  initial: ReadingPreferences;
  active?: boolean;
  version?: number;
  io: ReadingIO;
  onVersionChange: (version: number) => void;
  enabled: boolean;
}) {
  const client = useQueryClient();
  const owner = useContext(SettingsSessionContext);
  const navigation = useContext(RecordReviewNavigation);
  const region = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (navigation && owner?.subject && owner.readCurrent() && region.current)
      navigation.restore(region.current, owner.subject);
  }, [navigation, owner]);
  const ambient = useSettingsAmbient();
  const [baseline, setBaseline] = useState(initial);
  const [edits, setEdits] = useState<AudienceDefaults>({});
  const [retry, setRetry] = useState<PreferenceChange | null>(null);
  const [status, setStatus] = useState<
    'idle' | 'saving' | 'verify' | 'reading' | 'unknown' | 'saved' | 'failed' | 'conflict' | 'reload'
  >('idle');
  const [retryAt, setRetryAt] = useState(0);
  const waiting = usePreferenceRetry(undefined, retryAt);
  const flight = useRef(false);
  const floor = useRef(version);
  floor.current = Math.max(floor.current, version, baseline.version);
  const live = useRef(false);
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const current = () => live.current && (!owner || owner.readCurrent());
  const feedback = useRef<HTMLParagraphElement>(null);
  const followHelp = followAudienceHelp(getLocale());
  const options: [RecordAction, string, string?][] = [
    ['state', m.library_nav_tracked_entries()],
    ['like', m.library_dynamic_liked(), m.library_record_like_default_help()],
    ['rating', m.library_record_ratings()],
    [
      'follow',
      m.library_follow_visibility(),
      followHelp[edits.follow ?? baseline.shelf?.recordAudiences?.follow ?? 'private'],
    ],
    ['collection', m.library_collection_new(), m.library_record_collection_default_help()],
  ];
  const dirty = Object.keys(edits).length > 0;
  const canRefresh = !retry && (status === 'idle' || status === 'saved' || status === 'conflict');
  const stale = version > baseline.version;
  const busy = status === 'saving' || status === 'reading' || status === 'verify';
  const locked = !enabled || busy || !!retry || status === 'reload';
  useLayoutEffect(() => {
    if (canRefresh && initial.version > baseline.version && initial.version >= floor.current && current()) {
      setBaseline(initial);
      setStatus(changedAudiences(baseline, initial, edits) ? 'conflict' : 'idle');
    }
  }, [canRefresh, initial, edits, baseline, owner]);
  useVisibleRead(
    status === 'verify' ? retry : version,
    active && ((canRefresh && stale) || status === 'verify') && !waiting ? 0 : null,
    () => void synchronize('read'),
  );
  useSettingsNavigationDraft('record-defaults', dirty, () => dirty);
  async function synchronize(action: 'read' | 'save') {
    if (flight.current || !current() || retryAt > ambient.now()) return;
    const write = action === 'save' && status !== 'reload' && (!stale || !!retry);
    if (write && !enabled) return;
    flight.current = true;
    setStatus(write ? 'saving' : 'reading');
    let receiptVersion: number | undefined;
    try {
      if (write) {
        const input = retry ?? {
          expectedVersion: baseline.version,
          shelf: { recordAudiences: edits },
          idempotencyKey: ambient.id(),
        };
        const result = await withManagedReadDeadline(() => io.save(input), undefined, ambient.timer).catch(() => null);
        if (!current()) return;
        if (result && !result.ok) setRetryAt(preferenceRetryDeadline(result.failure?.retryAfter, ambient.now()));
        if (!result || (!result.ok && result.reason !== 'conflict')) {
          if (!result || result.reason === 'unavailable' || result.reason === 'preparing') setRetry(input);
          const lost =
            !result ||
            (result.reason === 'unavailable' && result.failure?.status == null && !result.failure?.retryAfter);
          setStatus(lost ? 'verify' : 'failed');
          return;
        }
        setRetry(null);
        if (!result.ok && result.failure?.retryAfter) {
          setStatus('reload');
          return;
        }
        if (result.ok) {
          receiptVersion = result.preferences.version;
          floor.current = Math.max(floor.current, receiptVersion);
          onVersionChange(receiptVersion);
          if (receiptVersion >= floor.current) setBaseline(result.preferences);
          await client.cancelQueries({ queryKey: defaultAudienceQuery });
          void client.invalidateQueries({ queryKey: defaultAudienceQuery });
          if (!current()) return;
        }
      }
      const page = await withManagedReadDeadline((signal) => io.read(signal), undefined, ambient.timer);
      if (!current()) return;
      if (
        !('preferences' in page) ||
        !page.preferences.advice?.allowedActions.read.allowed ||
        page.preferences.version < floor.current
      ) {
        if ('failure' in page) setRetryAt(preferenceRetryDeadline(page.failure.retryAfter, ambient.now()));
        setStatus('reload');
        return;
      }
      setBaseline(page.preferences);
      onVersionChange(page.preferences.version);
      if (dirty && receiptVersion !== page.preferences.version)
        void client.invalidateQueries({ queryKey: defaultAudienceQuery });
      // An observed match can describe current visibility, but only the original receipt confirms this save.
      if (!write && retry) {
        setStatus('unknown');
        return;
      }
      const confirmed = options.every(
        ([kind]) =>
          edits[kind] === undefined || edits[kind] === (page.preferences.shelf?.recordAudiences?.[kind] ?? 'private'),
      );
      if (confirmed) {
        setEdits({});
        setStatus(receiptVersion === undefined ? 'idle' : 'saved');
      } else {
        setStatus(write || changedAudiences(baseline, page.preferences, edits) ? 'conflict' : 'idle');
      }
    } catch {
      if (current()) setStatus('reload');
    } finally {
      flight.current = false;
    }
  }
  return (
    <ContentSection>
      <ContentSectionHeader>
        <ContentSectionTitle>
          <h2>{m.library_record_defaults()}</h2>
        </ContentSectionTitle>
        <ContentSectionDescription>{m.library_record_defaults_help()}</ContentSectionDescription>
      </ContentSectionHeader>
      <ContentSectionBody ref={region} className="space-y-2">
        <p className="text-sm text-muted-foreground">
          {m.library_record_link_default_help()}{' '}
          <a
            className="font-medium text-foreground underline underline-offset-4"
            data-history-return-key="favorite"
            href={recordHref(getLocale(), { kind: 'favorites', audience: 'public' })}
            onClick={(event) => {
              if (owner?.subject && owner.readCurrent()) navigation?.open(event, owner.subject);
            }}
          >
            {m.library_review_public_links()}
          </a>
        </p>
        {options.map(([kind, label, help]) => (
          <div key={kind} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-sm">
            <span className="wrap-anywhere">{label}</span>
            <RecordAudienceField
              label={label}
              {...(kind === 'follow' ? { descriptions: followHelp } : {})}
              value={edits[kind] ?? baseline.shelf?.recordAudiences?.[kind] ?? 'private'}
              disabled={locked}
              onChange={(next) => {
                const changed = { ...edits, [kind]: next };
                if (next === (baseline.shelf?.recordAudiences?.[kind] ?? 'private')) delete changed[kind];
                setEdits(changed);
                setStatus('idle');
              }}
            />
            {edits[kind] !== undefined && (status === 'unknown' || status === 'conflict') && (
              <p className="col-span-2 text-muted-foreground">
                {m.settings_privacy_current({
                  visibility: audienceLabel(baseline.shelf?.recordAudiences?.[kind] ?? 'private'),
                })}
              </p>
            )}
            {help && (
              <p className="col-span-2 text-muted-foreground">
                {help}{' '}
                {(kind === 'like' || kind === 'follow') && (
                  <a
                    className="inline-block font-medium text-foreground underline underline-offset-4"
                    data-history-return-key={kind}
                    href={recordHref(getLocale(), {
                      kind: kind === 'follow' ? 'following' : 'likes',
                      audience: kind === 'follow' ? 'all' : 'public',
                    })}
                    onClick={(event) => {
                      if (owner?.subject && owner.readCurrent()) navigation?.open(event, owner.subject);
                    }}
                  >
                    {kind === 'follow' ? m.saved_manage_audience() : m.library_review_public_likes()}
                  </a>
                )}
              </p>
            )}
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            className="ui-control"
            type="button"
            disabled={waiting || (!enabled && status !== 'reload') || busy || (!dirty && status !== 'reload' && !retry)}
            onClick={(event) => {
              if (event.detail === 0) feedback.current?.focus({ preventScroll: true });
              void synchronize('save');
            }}
          >
            {status === 'reload'
              ? m.settings_retry()
              : retry
                ? m.settings_shelf_retry()
                : m.settings_save_visibility_defaults()}
          </Button>
          {dirty && !locked ? (
            <Button
              className="ui-control"
              type="button"
              variant="outline"
              onClick={() => {
                setEdits({});
                setStatus('idle');
              }}
            >
              {m.library_collection_cancel()}
            </Button>
          ) : null}
          <p ref={feedback} tabIndex={-1} role="status" className="text-sm text-muted-foreground">
            {waiting
              ? m.settings_retry_wait()
              : status === 'reading' || status === 'verify'
                ? m.settings_sections_loading()
                : status === 'conflict'
                  ? m.library_conflict()
                  : status === 'saved'
                    ? m.settings_saved()
                    : status === 'saving'
                      ? m.settings_saving()
                      : status === 'reload'
                        ? m.settings_visibility_reload()
                        : retry
                          ? m.settings_visibility_retry()
                          : status === 'failed'
                            ? m.settings_shelf_failed()
                            : null}
          </p>
        </div>
      </ContentSectionBody>
    </ContentSection>
  );
}
