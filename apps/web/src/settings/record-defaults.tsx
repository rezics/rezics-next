import { useRef, useState } from 'react';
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
  const [baseline, setBaseline] = useState(initial);
  const [edits, setEdits] = useState<AudienceDefaults>({});
  const [retry, setRetry] = useState<PreferenceChange | null>(null);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'failed' | 'conflict' | 'reload'>('idle');
  const flight = useRef(false);
  const options: [RecordAction, string][] = [
    ['state', m.library_nav_tracked_entries()],
    ['like', m.library_dynamic_liked()],
    ['rating', m.library_record_ratings()],
    ['follow', m.library_nav_following()],
    ['favorite', m.favorites_heading()],
  ];
  const locked = !enabled || status === 'saving' || !!retry || status === 'reload';
  async function save() {
    if (flight.current || !enabled) return;
    flight.current = true;
    setStatus('saving');
    const input = retry ?? {
      expectedVersion: baseline.version,
      shelf: { recordAudiences: edits },
      idempotencyKey: crypto.randomUUID(),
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
        setEdits({});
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
      setStatus(result?.ok ? 'saved' : result ? 'conflict' : 'idle');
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
      <ContentSectionBody className="space-y-3">
        {options.map(([kind, label]) => (
          <div key={kind} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>{label}</span>
            <RecordAudienceField
              label={label}
              value={edits[kind] ?? baseline.shelf?.recordAudiences?.[kind] ?? 'private'}
              disabled={locked}
              onChange={(next) => {
                setEdits({ ...edits, [kind]: next });
                setStatus('idle');
              }}
            />
          </div>
        ))}
        <Button
          type="button"
          disabled={!enabled || status === 'saving' || (!Object.keys(edits).length && status !== 'reload' && !retry)}
          onClick={() => void save()}
        >
          {status === 'reload'
            ? m.settings_retry()
            : retry
              ? m.settings_shelf_retry()
              : m.settings_privacy_save_choice()}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {status === 'conflict'
            ? m.library_conflict()
            : status === 'saved'
              ? m.settings_saved()
              : status === 'failed' || status === 'reload'
                ? m.settings_shelf_failed()
                : null}
        </p>
      </ContentSectionBody>
    </ContentSection>
  );
}
