export type YouTubeGalleryVideo = Readonly<{ provider: 'youtube'; id: string }>;

export const youtubeEmbedOrigin = 'https://www.youtube-nocookie.com';

const youtubeId = /^[A-Za-z0-9_-]{11}$/u;

export function galleryVideoAddresses(source: YouTubeGalleryVideo, origin?: string) {
  if (source.provider !== 'youtube' || !youtubeId.test(source.id)) return undefined;
  const watch = new URL('https://www.youtube.com/watch');
  watch.searchParams.set('v', source.id);
  const embed = new URL(`/embed/${source.id}`, youtubeEmbedOrigin);
  if (origin) {
    embed.searchParams.set('enablejsapi', '1');
    embed.searchParams.set('origin', origin);
    embed.searchParams.set('playsinline', '1');
  }
  return { watch: watch.href, embed: embed.href };
}
