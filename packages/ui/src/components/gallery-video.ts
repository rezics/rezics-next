type YouTubeGalleryVideo = Readonly<{ provider: 'youtube'; id: string }>;
export type GalleryVideoSource = YouTubeGalleryVideo | Readonly<{ provider: 'external'; href: string }>;

export const youtubeEmbedOrigin = 'https://www.youtube-nocookie.com';

const youtubeId = /^[A-Za-z0-9_-]{11}$/u;
const youtubeHosts = new Set(['www.youtube.com', 'youtube.com', 'm.youtube.com']);

export function parseGalleryVideo(url: URL): GalleryVideoSource | undefined {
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

export function galleryVideoKey(source: GalleryVideoSource) {
  return source.provider === 'youtube' ? `youtube:${source.id}` : source.href;
}

export function galleryVideoAddresses(source: YouTubeGalleryVideo, origin?: string) {
  if (source.provider !== 'youtube' || !youtubeId.test(source.id)) return undefined;
  const watch = new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v', source.id);
  const embed = new URL(`/embed/${source.id}`, youtubeEmbedOrigin);
  if (origin) {
    embed.searchParams.set('enablejsapi', '1');
    embed.searchParams.set('origin', origin);
    embed.searchParams.set('controls', '0');
    embed.searchParams.set('playsinline', '1');
  }
  return { watch: watch.href, embed: embed.href };
}
