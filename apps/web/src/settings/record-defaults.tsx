import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react';
import { recordHref } from '../library/record-links';
import { getLocale } from '../paraglide/runtime.js';
import type { CollectionNavigation } from './collection-privacy';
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
  defaultAudienceQuery,
  type AudienceDefaults,
  type RecordAction,
} from '../library/record-audience';
import { m } from '../paraglide/messages.js';
import type { PreferenceChange, ReadingPreferences } from './preferences';
import type { ReadingIO } from './reading-preferences';
import { useSettingsNavigationDraft } from './reading-navigation';
import { useSettingsAmbient } from './adapters/ambient-view.tsx';

export const RecordReviewNavigation = createContext<CollectionNavigation | null>(null);

/** Save only edited defaults. Publishing previous records always takes a separate action. */
export function RecordDefaults({
  initial,
  io,
  onVersionChange,
  enabled,
}: {
  initial: ReadingPreferences;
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
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed' | 'conflict' | 'reload'>('idle');
  const flight = useRef(false);
  const feedback = useRef<HTMLParagraphElement>(null);
  const options: [RecordAction, string, string?][] = [
    ['state', m.library_nav_tracked_entries()],
    ['like', m.library_dynamic_liked(), m.library_record_like_default_help()],
    ['rating', m.library_record_ratings()],
    [
      'follow',
      m.library_follow_visibility(),
      (edits.follow ?? baseline.shelf?.recordAudiences?.follow) === 'public'
        ? m.library_follow_public_help()
        : m.library_follow_private_help(),
    ],
    ['collection', m.library_collection_new(), m.library_record_collection_default_help()],
  ];
  const locked = !enabled || status === 'saving' || !!retry || status === 'reload';
  const dirty = Object.keys(edits).length > 0;
  useSettingsNavigationDraft('record-defaults', dirty, () => dirty || flight.current);
  async function save() {
    if (flight.current || !enabled) return;
    flight.current = true;
    setStatus('saving');
    const input = retry ?? {
      expectedVersion: baseline.version,
      shelf: { recordAudiences: edits },
      idempotencyKey: ambient.id(),
    };
    try {
      const result = status === 'reload' ? null : await io.save(input);
      if (result && !result.ok && result.reason !== 'conflict') {
        if (result.reason === 'unavailable') setRetry(input);
        setStatus('failed');
        return;
      }
      setRetry(null);
      if (result?.ok) {
        setBaseline(result.preferences);
        await client.cancelQueries({ queryKey: defaultAudienceQuery });
        await client.invalidateQueries({ queryKey: defaultAudienceQuery });
        onVersionChange(result.preferences.version);
      }
      const page = await io.read().catch(() => null);
      if (!page || !('preferences' in page)) {
        setStatus('reload');
        return;
      }
      setBaseline(page.preferences);
      onVersionChange(page.preferences.version);
      if (!result?.ok || result.preferences.version !== page.preferences.version)
        await client.invalidateQueries({ queryKey: defaultAudienceQuery });
      const confirmed = options.every(
        ([kind]) =>
          edits[kind] === undefined || edits[kind] === (page.preferences.shelf?.recordAudiences?.[kind] ?? 'private'),
      );
      if (confirmed) setEdits({});
      setStatus(confirmed ? 'saved' : 'conflict');
    } catch {
      if (status !== 'reload') setRetry(input);
      setStatus(status === 'reload' ? 'reload' : 'failed');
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
              {...(kind === 'follow'
                ? { descriptions: { private: m.library_follow_private_help(), public: m.library_follow_public_help() } }
                : {})}
              value={edits[kind] ?? baseline.shelf?.recordAudiences?.[kind] ?? 'private'}
              disabled={locked}
              onChange={(next) => {
                const changed = { ...edits, [kind]: next };
                if (next === (baseline.shelf?.recordAudiences?.[kind] ?? 'private')) delete changed[kind];
                setEdits(changed);
                setStatus('idle');
              }}
            />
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
            disabled={!enabled || status === 'saving' || (!dirty && status !== 'reload' && !retry)}
            onClick={(event) => {
              if (event.detail === 0) feedback.current?.focus({ preventScroll: true });
              void save();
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
            {status === 'conflict'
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
