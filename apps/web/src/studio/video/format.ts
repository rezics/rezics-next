import { videoLanguageKey, type VideoChapter, type VideoRights, type VideoTrack } from '@rezics/definitions/video';

export const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
export const uuidValue = new RegExp('^' + uuid + '$');
export const language = '[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{1,8})*';

/** The editor and review use UTC, including across repeated local hours at daylight-saving changes. */
export function dateInput(value?: string) {
  return value
    ? new Date(value)
        .toISOString()
        .slice(0, 23)
        .replace(/\.000$/, '')
    : '';
}

export function dateRange(data: FormData, rights?: VideoRights) {
  const start = String(data.get('startsAt') ?? '');
  const end = String(data.get('endsAt') ?? '');
  // Some browsers allow a five-digit year in a local date control. Keep the wire format at four.
  for (const time of [start, end]) {
    if (
      time &&
      (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?$/.test(time) ||
        !Number.isFinite(Date.parse(time + 'Z')) ||
        !new Date(time + 'Z').toISOString().startsWith(time))
    )
      return;
  }
  const startsAt = start ? new Date(start + 'Z').toISOString() : rights?.startsAt;
  const endsAt = end ? new Date(end + 'Z').toISOString() : rights?.endsAt;
  if (
    (startsAt && endsAt && Date.parse(startsAt) >= Date.parse(endsAt)) ||
    (startsAt && rights?.startsAt && Date.parse(startsAt) < Date.parse(rights.startsAt)) ||
    (endsAt && rights?.endsAt && Date.parse(endsAt) > Date.parse(rights.endsAt))
  )
    return;
  return { ...(startsAt ? { startsAt } : {}), ...(endsAt ? { endsAt } : {}) };
}

export function listCodes(value: string, region: boolean) {
  const values = value.trim() ? value.trim().split(/[,，\s]+/) : [];
  const valid = region ? /^(?!xx)[a-z]{2}$/i : new RegExp('^' + language + '$');
  if (values.length > (region ? 249 : 64) || values.some((v) => v.length > 35 || !valid.test(v))) return;
  const codes = new Set<string>();
  for (const value of values) {
    const code = region ? value.toUpperCase() : videoLanguageKey(value);
    if (!code || codes.has(code)) return;
    codes.add(code);
  }
  return [...codes];
}

/** Compare complete tags. ISO aliases may be equivalent, a different script or territory never is. */
export function languagesCover(languages: string[], tracks: VideoTrack[]) {
  if (!languages.length) return true;
  const cleared = new Set(languages.map(videoLanguageKey));
  return (
    !cleared.has(null) &&
    tracks.every((track) => {
      if (!track.language && !['audio', 'muxed', 'subtitle'].includes(track.kind)) return true;
      const key = videoLanguageKey(track.language);
      return key !== null && cleared.has(key);
    })
  );
}

export function elapsed(ms: number) {
  const seconds = Math.floor(ms / 1000);
  const parts = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return (
    parts.map((n) => String(n).padStart(2, '0')).join(':') + (ms % 1000 ? '.' + String(ms % 1000).padStart(3, '0') : '')
  );
}

export function chaptersFrom(text: string, duration: number) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length > 128) return;
  const chapters: VideoChapter[] = [];
  for (const line of lines) {
    const match = /^(?:(\d+):)?([0-5]?\d):([0-5]\d)(?:\.(\d{1,3}))?\s+(.+)$/.exec(line.trim());
    if (!match) return;
    const title = match[5]!.trim();
    const startMs =
      ((Number(match[1] ?? 0) * 60 + Number(match[2])) * 60 + Number(match[3])) * 1000 +
      Number((match[4] ?? '').padEnd(3, '0'));
    if (!title || title.length > 160 || startMs <= (chapters.at(-1)?.startMs ?? -1) || startMs >= duration) return;
    chapters.push({ startMs, title });
  }
  return chapters;
}

export function size(bytes: number, locale: string) {
  const units = ['byte', 'kilobyte', 'megabyte', 'gigabyte'] as const;
  const level = bytes < 1000 ? 0 : bytes < 1e6 ? 1 : bytes < 1e9 ? 2 : 3;
  return (bytes / 1000 ** level).toLocaleString(locale, {
    style: 'unit',
    unit: units[level],
    maximumFractionDigits: 1,
  });
}
