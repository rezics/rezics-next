import type { VideoWatchSource } from './video.ts';
import { disclosedWatchUrl } from './watch-url.ts';

export type VideoProvider =
  | Readonly<{ provider: 'youtube'; id: string }>
  | Readonly<{ provider: 'external'; href: string }>;

const youtubeId = /^[A-Za-z0-9_-]{11}$/u;
const youtubeHosts = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com']);

export function videoProvider(url: URL): VideoProvider | undefined {
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return undefined;
  let id: string | undefined;
  if (url.hostname === 'youtu.be') {
    id = url.pathname.slice(1);
  } else if (youtubeHosts.has(url.hostname)) {
    if (url.pathname === '/watch') {
      const ids = url.searchParams.getAll('v');
      if (ids.length === 1) id = ids[0];
    } else if (url.pathname.startsWith('/shorts/')) {
      id = url.pathname.slice('/shorts/'.length);
    }
  }
  if (id && youtubeId.test(id)) return { provider: 'youtube', id };
  return { provider: 'external', href: url.href };
}

export function videoProviderKey(source: VideoProvider) {
  return source.provider === 'youtube' ? `youtube:${source.id}` : source.href;
}

/** Resolve conflicts before filtering by statement, time, language or preference.
 * No statement inherits any evidence from another spelling of the same URL. */
export function videoDestinations(watch: readonly VideoWatchSource[]) {
  const choices: { source: VideoProvider; statement: VideoWatchSource }[] = [];
  const edits = new Map<string, string | null>();
  for (const statement of watch) {
    const url = disclosedWatchUrl(statement.url);
    const source = url && videoProvider(url);
    if (!source || !statement.statementId) continue;
    choices.push({ source, statement });
    if (!statement.timelineId) continue;
    const key = videoProviderKey(source);
    if (!edits.has(key)) edits.set(key, statement.timelineId);
    else if (edits.get(key) !== statement.timelineId) edits.set(key, null);
  }
  return choices.map(({ source, statement }): { source: VideoProvider; statement: VideoWatchSource } => {
    if (edits.get(videoProviderKey(source)) !== null) return { source, statement };
    const { timelineId: _conflicting, ...rest } = statement;
    return { source, statement: rest };
  });
}
