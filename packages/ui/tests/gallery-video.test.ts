import { expect, test } from 'bun:test';
import { galleryVideoAddresses, galleryVideoKey, parseGalleryVideo } from '../src/components/gallery-video';

const id = 'M7lc1UVf-VE';

test('parses an external video into canonical playback and outbound addresses', () => {
  for (const input of [
    `https://www.youtube.com/watch?v=${id}&feature=shared`,
    `https://youtu.be/${id}?si=tracking`,
    `https://m.youtube.com/shorts/${id}`,
  ]) {
    const source = parseGalleryVideo(new URL(input));
    expect(source).toEqual({ provider: 'youtube', id });
    if (source?.provider !== 'youtube') throw new Error('Expected YouTube playback');
    const addresses = galleryVideoAddresses(source, 'https://rezics.test');
    expect(addresses?.watch).toBe(`https://www.youtube.com/watch?v=${id}`);
    expect(addresses?.embed).toBe(
      `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&origin=https%3A%2F%2Frezics.test&controls=0&playsinline=1`,
    );
  }
});

test('rejects origins and payloads outside the provider contract', () => {
  for (const input of [
    `http://www.youtube.com/watch?v=${id}`,
    `https://www.youtube.com:8443/watch?v=${id}`,
    `https://example.test@www.youtube.com/watch?v=${id}`,
  ]) {
    expect(parseGalleryVideo(new URL(input))).toBeUndefined();
  }
  expect(galleryVideoAddresses({ provider: 'youtube', id: '../path' })).toBeUndefined();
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
    const source = parseGalleryVideo(new URL(href));
    expect(source).toEqual({ provider: 'external', href });
    if (!source) throw new Error('Expected an outbound source');
    expect(galleryVideoKey(source)).toBe(href);
  }
});
