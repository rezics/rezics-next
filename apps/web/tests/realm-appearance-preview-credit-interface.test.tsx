import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ImageCredit } from '../src/community/community-presentation-parts';
import { image } from '../src/kernel/fake/community';

const credited = {
  ...image,
  credit: {
    rightsHolder: 'A. Maker',
    via: { name: 'Openverse', url: 'https://images.example/photo' },
    license: 'CC BY 4.0',
    obligations: [],
  },
};

test('appearance preview preserves the source name but links only a safe destination', () => {
  const render = (value: typeof image) =>
    renderToStaticMarkup(createElement(ImageCredit, { image: value, slot: 'avatar', full: true }));
  const markup = render(credited);
  expect(markup).toContain('A. Maker');
  expect(markup).toContain('href="https://images.example/photo"');
  expect(markup).toContain('rel="noopener noreferrer nofollow"');
  expect(markup).toContain('Openverse');
  expect(markup).toContain('CC BY 4.0');
  const unsafe = render({
    ...credited,
    credit: { ...credited.credit, via: { name: 'Openverse', url: 'javascript:alert(1)' } },
  });
  expect(unsafe).toContain('Openverse');
  expect(unsafe).not.toContain('href=');
  expect(render({ ...image, credit: null })).toBe('');
});
