import {
  videoLanguageKey,
  type VideoPlayback,
  type VideoReference,
  type VideoResolution,
  type VideoSource,
  type VideoTrack,
  type VideoWatchSource,
} from '@rezics/definitions/video';
import { catalogueWatchUrl } from '@rezics/definitions/contract';
import { validReference } from './links';
import { galleryVideoAddresses, galleryVideoKey, parseGalleryVideo } from '@rezics/ui/gallery';

type Destination = NonNullable<ReturnType<typeof parseGalleryVideo>>;

/** Projected from a disclosed statement. No URL implies language, status or a timeline. */
export type WatchChoice = Omit<VideoWatchSource, 'statementId' | 'url'> & {
  statement: string;
  source: Destination;
};

/** Retain each statement's own evidence, including language variants. Distinct edit claims
 * on one provider identity invalidate timing on every variant before any user filters run. */
export function watchDestinations(watch: readonly VideoWatchSource[]): WatchChoice[] {
  const choices: WatchChoice[] = [];
  const edits = new Map<string, string | null>();
  for (const { statementId, url, ...evidence } of watch) {
    const address = catalogueWatchUrl(url);
    const source = address && parseGalleryVideo(address);
    if (!source || !statementId) continue;
    choices.push({ ...evidence, statement: statementId, source });
    if (!evidence.timelineId) continue;
    const key = galleryVideoKey(source);
    if (!edits.has(key)) edits.set(key, evidence.timelineId);
    else if (edits.get(key) !== evidence.timelineId) edits.set(key, null);
  }
  for (const choice of choices) {
    if (edits.get(galleryVideoKey(choice.source)) === null) delete choice.timelineId;
  }
  return choices;
}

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
  const audio = languages(choice.audio);
  const subtitles = languages(choice.subtitles);
  const key = JSON.stringify([galleryVideoKey(source), audio, subtitles, choice.edition, choice.timelineId]);
  const details = {
    choice,
    key,
    preferred: !!choice.preferred,
    timelineId: choice.timelineId,
    audio,
    subtitles,
    captions: [],
  };
  if (source.provider === 'youtube') {
    const addresses = galleryVideoAddresses(source);
    if (addresses) return { ...details, mode: 'youtube', provider: source, host: 'YouTube', href: addresses.watch };
  } else {
    const url = new URL(source.href);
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
  requirements = {},
  manual,
}: {
  reference: VideoReference;
  delivery: VideoResolution;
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
  if (delivery.blocked !== false || !Array.isArray(delivery.watch) || !validReference(reference))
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
  if (!reference.packageRevisionId) {
    for (const choice of watchDestinations(delivery.watch)) {
      if (reference.timelineId && reference.timelineId !== choice.timelineId) continue;
      const option = destinationOption(choice);
      if (!option || (option.mode === 'link' && reference.startMs !== undefined)) continue;
      admit(option);
    }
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

// Track numbers and HLS indices belong to one package. Off is an explicit choice.
// Missing or ambiguous evidence withholds recovery instead of accepting the next default.
export type SelectedTracks = { audio: VideoTrack | null; subtitles: VideoTrack | null };
type Audio = { name: string; language: string };
const audioTrack = (track: VideoTrack) => track.kind === 'audio' || track.kind === 'muxed';

function unique<T>(items: T[]) {
  return items.length === 1 ? items[0] : undefined;
}

function trackLabel(track: Pick<VideoTrack, 'language' | 'label'>) {
  return !track.label || track.label === track.language ? '' : track.label.normalize();
}

function matches(track: VideoTrack, selected: Pick<VideoTrack, 'language' | 'label' | 'captions'>) {
  const language = videoLanguageKey(selected.language);
  return (
    !!language &&
    language !== 'und' &&
    videoLanguageKey(track.language) === language &&
    trackLabel(selected) === trackLabel(track) &&
    !!selected.captions === !!track.captions
  );
}

export function matchesAudio(track: VideoTrack, audio: Audio) {
  if (!audioTrack(track) || videoLanguageKey(audio.language) !== videoLanguageKey(track.language)) return false;
  // The verified master appends the package-local track ID to distinguish identical names.
  const name = (track.label || track.language || 'und').normalize();
  return audio.name === name || audio.name === name + ' (' + track.id + ')' || (!audio.name && !track.label);
}

export function selectedTracks(
  playback: Pick<VideoPlayback, 'tracks' | 'subtitles'>,
  audio: Audio | undefined,
  showing: number,
): SelectedTracks | null {
  const available = playback.tracks.filter(audioTrack);
  const chosen = audio ? unique(available.filter((track) => matchesAudio(track, audio))) : unique(available);
  if ((audio || available.length) && !chosen) return null;
  const subtitle = playback.subtitles[showing];
  const text =
    subtitle && unique(playback.tracks.filter((track) => track.kind === 'subtitle' && matches(track, subtitle)));
  if (showing !== -1 && !text) return null;
  const selection = { audio: chosen ?? null, subtitles: text ?? null };
  return matchingTracks(playback.tracks, selection) ? selection : null;
}

export function matchingTracks(tracks: VideoTrack[], selection: SelectedTracks): SelectedTracks | undefined {
  const available = tracks.filter(audioTrack);
  const audio = selection.audio
    ? unique(available.filter((track) => matches(track, selection.audio!)))
    : available.length
      ? undefined
      : null;
  const subtitles = selection.subtitles
    ? unique(tracks.filter((track) => track.kind === 'subtitle' && matches(track, selection.subtitles!)))
    : null;
  if (audio !== undefined && subtitles !== undefined) return { audio, subtitles };
}

export function subtitleIndex(playback: VideoPlayback, track: VideoTrack) {
  return unique(playback.subtitles.flatMap((item, i) => (matches(track, item) ? [i] : [])));
}

/** A transport retry may only cross to an untried, independently admitted equivalent stream. */
export function equivalentStream(
  option: Hosted,
  eligible: VideoOption[],
  attempted: ReadonlySet<string>,
  selection?: SelectedTracks | null,
) {
  if (selection === null) return;
  return eligible.find(
    (other) =>
      other.mode === 'stream' &&
      other.key !== option.key &&
      !attempted.has(other.key) &&
      other.timelineId === option.timelineId &&
      other.source.durationMs === option.source.durationMs &&
      (!selection || matchingTracks(other.source.tracks, selection)) &&
      option.audio.every((language) => other.audio.includes(language)) &&
      option.subtitles.every((language) => other.subtitles.includes(language)) &&
      option.captions.every((language) => other.captions.includes(language)),
  );
}

// Outbound links carry only an explicitly cited start. A private saved position or a live cue
// is never turned into a shareable URL. YouTube accepts whole seconds and has no outbound end.
export function watchAction(reference: VideoReference, option: Exclude<VideoOption, { mode: 'stream' }>) {
  if (
    option.mode !== 'youtube' ||
    !reference.timelineId ||
    reference.timelineId !== option.timelineId ||
    reference.startMs === undefined
  )
    return { href: option.href, openEnded: false };
  const url = new URL(option.href);
  const seconds = Math.floor(reference.startMs / 1000);
  url.searchParams.set('t', seconds + 's');
  return { href: url.href, seconds, openEnded: reference.endMs !== undefined };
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
