import {
  videoLanguageKey,
  type VideoReference,
  type VideoResolution,
  type VideoSource,
  type VideoTrack,
} from '@rezics/definitions/video';
import { validReference } from './links';
import { galleryVideoAddresses, galleryVideoKey, parseGalleryVideo } from '@rezics/ui/gallery';

type Destination = NonNullable<ReturnType<typeof parseGalleryVideo>>;

/** Projected from a disclosed statement. No URL implies language, status or a timeline. */
export type WatchChoice = {
  statement: string;
  source: Destination;
  edition?: string;
  timelineId?: string;
  preferred?: boolean;
  official?: boolean;
  audio?: string[];
  subtitles?: string[];
};

export type VideoRequirements = {
  audio?: string;
  subtitles?: string;
  captions?: boolean;
  sourceId?: string;
};

type Details = {
  key: string;
  timelineId?: string | undefined;
  audio: string[];
  subtitles: string[];
  captions: string[];
  preferred: boolean;
};

type Hosted = Details & { mode: 'stream'; source: VideoSource };
type External = Details & { choice: WatchChoice; href: string; host: string };
export type VideoOption =
  | Hosted
  | (External & { mode: 'youtube'; provider: Extract<Destination, { provider: 'youtube' }> })
  | (External & { mode: 'link' });

export type VideoChoices = {
  options: VideoOption[];
  selected?: VideoOption | undefined;
  local: boolean;
  restricted: boolean;
  meetsRequirements: (option: VideoOption) => boolean;
};

function languages(values: string[] = []) {
  return [...new Set(values.map(videoLanguageKey).filter((language) => language !== null))];
}

function trackLanguages(tracks: VideoTrack[], match: (track: VideoTrack) => boolean) {
  return languages(tracks.flatMap((track) => (match(track) && track.language ? [track.language] : [])));
}

function covers(source: VideoSource, reference: VideoReference) {
  return (
    source.subjectId === reference.subjectId &&
    (!reference.timelineId || source.timelineId === reference.timelineId) &&
    (!reference.packageRevisionId || source.packageRevisionId === reference.packageRevisionId) &&
    (reference.startMs ?? 0) < source.durationMs &&
    (reference.endMs ?? 0) <= source.durationMs
  );
}

export function videoSourceKey(source: VideoSource) {
  return 'stream:' + source.publicationId + ':' + source.revision;
}

function streamOption(source: VideoSource): Hosted {
  return {
    key: videoSourceKey(source),
    mode: 'stream',
    source,
    timelineId: source.timelineId,
    preferred: source.featured,
    audio: trackLanguages(source.tracks, ({ kind }) => kind === 'audio' || kind === 'muxed'),
    subtitles: trackLanguages(source.tracks, ({ kind }) => kind === 'subtitle'),
    captions: trackLanguages(source.tracks, (track) => track.kind === 'subtitle' && !!track.captions),
  };
}

function destinationOption(choice: WatchChoice): VideoOption | undefined {
  const { source } = choice;
  const key = galleryVideoKey(source);
  const details = {
    choice,
    key,
    preferred: !!choice.preferred,
    timelineId: choice.timelineId,
    audio: languages(choice.audio),
    subtitles: languages(choice.subtitles),
    captions: [],
  };
  if (source.provider === 'youtube') {
    const addresses = galleryVideoAddresses(source);
    if (addresses) return { ...details, mode: 'youtube', provider: source, host: 'YouTube', href: addresses.watch };
  } else {
    let url;
    try {
      url = new URL(source.href);
    } catch {
      return;
    }
    if (parseGalleryVideo(url)?.provider === 'external')
      return { ...details, mode: 'link', host: url.hostname, href: url.href };
  }
}

function priority(choice: VideoOption) {
  if (choice.preferred) return choice.mode === 'stream' ? 0 : -1;
  if (choice.mode === 'stream') return 1;
  if (choice.mode === 'youtube' && choice.choice.official) return 2;
  return 3;
}

/** Work and occurrence admission precedes every action, including a device file. A blocked
 * decision cannot become a provider fallback. Only a positive read can establish an empty list. */
export function resolveVideo({
  reference,
  delivery,
  destinations,
  requirements = {},
  manual,
}: {
  reference: VideoReference;
  delivery: VideoResolution;
  destinations: readonly WatchChoice[];
  requirements?: VideoRequirements;
  manual?: string | undefined;
}): VideoChoices {
  const options: VideoOption[] = [];
  const audio = videoLanguageKey(requirements.audio) ?? requirements.audio;
  const subtitles = videoLanguageKey(requirements.subtitles) ?? requirements.subtitles;
  const meetsRequirements = (option: VideoOption) =>
    (!audio || option.audio.includes(audio)) &&
    (!subtitles || option.subtitles.includes(subtitles)) &&
    (!requirements.captions || (subtitles ? option.captions.includes(subtitles) : option.captions.length > 0));
  if (delivery.blocked !== false || !validReference(reference))
    return { options, local: false, restricted: true, meetsRequirements };
  const byKey = new Map<string, VideoOption>();
  function admit(option: VideoOption) {
    const id = option.mode === 'stream' ? option.source.publicationId : option.choice.statement;
    if (requirements.sourceId && requirements.sourceId !== id) return;
    // Keep the actual statement supporting the chosen action. Never combine claims across URLs.
    const existing = byKey.get(option.key);
    if (
      !existing ||
      Number(meetsRequirements(option)) > Number(meetsRequirements(existing)) ||
      (meetsRequirements(option) === meetsRequirements(existing) && priority(option) < priority(existing))
    )
      byKey.set(option.key, option);
  }
  for (const source of delivery.sources) {
    if (covers(source, reference)) admit(streamOption(source));
  }
  const edits = new Map<string, string | null>();
  for (const choice of destinations) {
    if (!choice.timelineId) continue;
    const key = galleryVideoKey(choice.source);
    if (!edits.has(key)) edits.set(key, choice.timelineId);
    else if (edits.get(key) !== choice.timelineId) edits.set(key, null);
  }
  for (const choice of destinations) {
    const conflict = edits.get(galleryVideoKey(choice.source)) === null;
    if (
      reference.packageRevisionId ||
      (reference.timelineId && (conflict || reference.timelineId !== choice.timelineId))
    )
      continue;
    const option = destinationOption(choice);
    if (!option || (option.mode === 'link' && reference.startMs !== undefined)) continue;
    if (conflict) option.timelineId = undefined;
    admit(option);
  }
  options.push(...byKey.values());
  options.sort((a, b) => priority(a) - priority(b));
  const selected = options.find((option) => (!manual || option.key === manual) && meetsRequirements(option));
  const local = !(
    reference.timelineId ||
    reference.packageRevisionId ||
    requirements.sourceId ||
    requirements.audio ||
    requirements.subtitles ||
    requirements.captions
  );
  return { options, selected, local, restricted: false, meetsRequirements };
}

/** A transport retry may only cross to an untried, independently admitted equivalent stream. */
export function equivalentStream(option: Hosted, eligible: VideoOption[], attempted: ReadonlySet<string>) {
  return eligible.find(
    (other) =>
      other.mode === 'stream' &&
      other.key !== option.key &&
      !attempted.has(other.key) &&
      other.timelineId === option.timelineId &&
      other.source.durationMs === option.source.durationMs &&
      option.audio.every((language) => other.audio.includes(language)) &&
      option.subtitles.every((language) => other.subtitles.includes(language)) &&
      option.captions.every((language) => other.captions.includes(language)),
  );
}

/** The user's explicit provider action is the earliest point that a time can leave this page. */
export function resumePoint(
  reference: VideoReference,
  option: VideoOption,
  cue?: { timelineId: string; seconds: number },
) {
  if (option.mode === 'link' || !option.timelineId) return 0;
  if (
    cue &&
    cue.timelineId === option.timelineId &&
    Number.isFinite(cue.seconds) &&
    cue.seconds * 1000 >= (reference.startMs ?? 0) &&
    (option.mode !== 'stream' || cue.seconds * 1000 < option.source.durationMs) &&
    (reference.endMs === undefined || cue.seconds * 1000 < reference.endMs)
  )
    return cue.seconds;
  return reference.timelineId === option.timelineId ? (reference.startMs ?? 0) / 1000 : 0;
}
