import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CreateSubjectEntry } from '../src/features/catalogue/create-subject-entry';

test('creation renders a compact, wrapping anchor with a full physical target on phones and coarse pointers', () => {
  const html = renderToStaticMarkup(<CreateSubjectEntry locale="de" />);
  expect(html).toMatch(/^<a href="\/de\/catalogue\/new".*>Eintrag erstellen<\/a>$/);
  const classes = html.match(/class="([^"]+)"/)?.[1]?.split(' ');
  expect(classes).toEqual(
    expect.arrayContaining([
      'h-8',
      'max-md:min-h-11',
      'pointer-coarse:min-h-11',
      'max-w-full',
      'whitespace-normal',
      '[overflow-wrap:anywhere]',
      'focus-visible:outline-2',
      'focus-visible:outline-solid',
    ]),
  );
  expect(classes?.some((name) => name.includes('hitbox'))).toBe(false);
  expect(classes).not.toContain('whitespace-nowrap');
});
