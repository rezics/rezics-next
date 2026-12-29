import { expect, test } from 'bun:test';
import { galleryVideoAddresses } from '../src/components/gallery-video';

test('the provider adapter builds privacy-enhanced playback and keeps the watch action separate', () => {
  const id = 'M7lc1UVf-VE';
  const addresses = galleryVideoAddresses({ provider: 'youtube', id }, 'https://rezics.test');
  expect(addresses?.watch).toBe(`https://www.youtube.com/watch?v=${id}`);
  expect(addresses?.embed).toBe(
    `https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&origin=https%3A%2F%2Frezics.test&playsinline=1`,
  );

  expect(galleryVideoAddresses({ provider: 'youtube', id: '../path' })).toBeUndefined();
});
