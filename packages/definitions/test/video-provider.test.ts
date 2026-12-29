import { expect, test } from 'bun:test';
import { videoProviderKey, videoProvider } from '../src/video.ts';

const id = 'M7lc1UVf-VE';

test('canonical provider identities span watch, short and shared links', () => {
  for (const input of [
    `https://www.youtube.com/watch?v=${id}&feature=shared`,
    `https://youtu.be/${id}?si=tracking`,
    `https://m.youtube.com/shorts/${id}`,
  ]) {
    const source = videoProvider(new URL(input));
    expect(source).toEqual({ provider: 'youtube', id });
  }
});

test('rejects origins and payloads outside the provider contract', () => {
  for (const input of [
    `http://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com:8443/watch?v=${id}`,
    `https://example.test@www.youtube.com/watch?v=${id}`,
  ]) {
    expect(videoProvider(new URL(input))).toBeUndefined();
  }
});

test('safe HTTPS sources without inline playback keep the real outbound URL', () => {
  for (const href of [
    'https://vimeo.com/123456',
    `https://www.youtube.com.example.test/watch?v=${id}`,
    `https://www.youtube.com/watch?v=${id}&v=ABCDEFGHIJK`,
    `https://www.youtube.com/watch?v=${id}%0A`,
    `https://youtu.be/${id}/other`,
    `https://www.youtube.com/playlist?v=${id}`,
  ]) {
    const source = videoProvider(new URL(href));
    expect(source).toEqual({ provider: 'external', href });
    if (!source) throw new Error('Expected an outbound source');
    expect(videoProviderKey(source)).toBe(href);
  }
});
