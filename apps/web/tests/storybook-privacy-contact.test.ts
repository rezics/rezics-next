import { expect, test } from 'bun:test';
import { privacyContactPreview } from '../.storybook/privacy-contact-preview.ts';

test('publishes the Privacy contact path as an exact redirect to the Auth preview', () => {
  const plugin = privacyContactPreview('./account/');
  const emit = plugin.generateBundle;
  if (typeof emit !== 'function') throw new Error('Privacy contact must emit a static asset redirect');
  const assets: unknown[] = [];
  Reflect.apply(emit, { emitFile: (asset: unknown) => assets.push(asset) }, []);
  expect(assets).toEqual([
    {
      type: 'asset',
      fileName: '_redirects',
      source:
        '/auth/privacy-contact /account/iframe.html?id=account-site-privacy-contact--public-preview&viewMode=story 302\n',
    },
  ]);
});
