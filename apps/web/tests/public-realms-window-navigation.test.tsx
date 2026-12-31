import { visitedPageName } from '../src/stories/support/visited-page-name';
import { setup } from './public-realms-fixture.ts';
import { expect, test } from 'bun:test';
import { m } from '../src/paraglide/messages.js';

test('production route remounts reread Next, Previous and First with bounded admitted-only coordinates and exact addresses', async () => {
  const app = await setup();
  try {
    const article = app.host.querySelector('article');
    expect(app.link(visitedPageName('previous'))).toBeUndefined();
    await app.click(visitedPageName('next'), true);
    expect(app.host.querySelector('article')).not.toBe(article);
    expect(app.host.ownerDocument.activeElement).toBe(app.host.querySelector('article'));
    expect(app.link(visitedPageName('previous'))?.getAttribute('href')).toBe(
      '/en/@mira/realms?keep=a%20b&keep=%2f#reading',
    );
    await app.click(visitedPageName('previous'));
    expect(app.calls).toEqual([null, 'c1', null]);
    for (let index = 0; index < 12; index++) await app.click(visitedPageName('next'));
    expect(app.visit().coordinates).toEqual(['c4', 'c5', 'c6', 'c7', 'c8', 'c9', 'c10', 'c11', 'c12']);
    expect(app.host.textContent).toContain(m.public_account_realms_empty());
    expect(app.link(visitedPageName('next'))).toBeUndefined();
    await app.click(visitedPageName('first'));
    expect(app.calls.at(-1)).toBeNull();
    expect(app.router.history.location.href).toBe('/en/@mira/realms?keep=a%20b&keep=%2f#reading');
    expect(app.link('Current Realm')?.getAttribute('href')).toBe('/en/realms/current');
    expect(app.visit().coordinates).toEqual([undefined]);
    expect(app.queryClient.getQueryCache().getAll()).toHaveLength(0);
  } finally {
    await app.close();
  }
});
