import type { ReactNode } from 'react';
import { fieldLabel, pageText, type Snak } from '../pages/shared';
import { m } from '../../paraglide/messages.js';
import type { WorkConnectionsProps } from '../pages/semantic-render-port';
import type { WorkOccurrence } from './work-connection-model';

/** Keep the cut, credit and source on this occurrence, even when two cues share a title or time. */
export function MusicCue({
  row,
  profile,
  description,
  title,
  selected,
  note,
}: {
  row: WorkOccurrence;
  profile: WorkConnectionsProps;
  description: string;
  title: ReactNode;
  selected: boolean;
  note: (part: Snak, index: number) => ReactNode;
}) {
  const { locale, release } = profile;
  const o = { locale: locale as never };
  const target = row.holder === profile.id ? row.type : profile.type;
  const destination = row.type && release?.types[row.type];
  const kind = destination && fieldLabel(pageText(destination.labels, locale), locale);
  const music = target && release?.types[target];
  const recording = music && (target === 'schema:MusicRecording' || music.bases.includes('schema:MusicRecording'));
  const times: string[] = [];
  const scene: ReactNode[] = [];
  const details: ReactNode[] = [];
  row.statement.qualifiers.forEach((part, index) => {
    const { property, value } = part;
    const text = value.type === 'value' && property.data_type === 'string' && value.content;
    if (typeof text === 'string' && text.trim()) {
      if (property.id === 'rezics:timecode') {
        times.push(text);
        return;
      }
      if (property.id === 'rezics:chapterLocator' || property.id === 'rezics:versionConstraint') {
        scene.push(<bdi key={index}>{text}</bdi>);
        return;
      }
      if (property.id === 'wdt:P1932') {
        details.push(
          <span key={index}>
            {m.music_reader_credited_as({}, o)} <bdi>{text}</bdi>
          </span>,
        );
        return;
      }
    }
    details.push(note(part, index));
  });
  const heading = (
    <div className="flex flex-wrap items-center gap-x-3">
      {title}
      <span id={description + '-kind'} className="inline-flex flex-wrap gap-x-2 text-sm">
        {selected && <span className="font-medium">{m.music_cue_selected({}, o)}</span>}
        {kind && (
          <span className="text-sm text-muted-foreground" lang={kind.lang ?? undefined}>
            {kind.text}
          </span>
        )}
        {!recording && <span className="text-sm font-medium">{m.music_cue_recording_unknown({}, o)}</span>}
      </span>
    </div>
  );
  const inbound = row.holder !== profile.id;
  return (
    <div className="grid min-w-0 gap-x-4 pt-2 wrap-anywhere sm:grid-cols-[7rem_minmax(0,1fr)]" data-slot="music-cue">
      {inbound && <div className="sm:col-start-2 sm:row-start-1">{heading}</div>}
      <div
        id={description}
        className="flex min-w-0 flex-wrap items-center gap-x-3 text-sm sm:col-span-2 sm:grid sm:grid-cols-subgrid"
      >
        <span className="font-medium tabular-nums">{times.join(' · ') || m.music_cue_time_unknown({}, o)}</span>
        <span className="flex min-w-0 flex-wrap gap-x-3 text-muted-foreground">{scene}</span>
      </div>
      <div className="min-w-0 sm:col-start-2">
        {!inbound && heading}
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">{details}</div>
        {!row.statement.references.length && (
          <p className="text-sm text-muted-foreground">{m.authored_no_citations({}, o)}</p>
        )}
      </div>
    </div>
  );
}
