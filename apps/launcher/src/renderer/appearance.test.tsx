import { expect, test } from 'bun:test';
import { act, StrictMode } from 'react';
import { withDesktop } from './desktop-test';

const key = 'rezics.launcher.appearance';

test('appearance follows the device by default and persists explicit choices across launcher sessions', () =>
  withDesktop(async ({ root, window }) => {
    const { AppearanceProvider, AppearanceSettings } = await import('./appearance');
    const html = window.document.documentElement;
    const show = (session: number, settings = true) =>
      act(async () =>
        root.render(
          <StrictMode>
            <AppearanceProvider key={session}>
              {settings ? <AppearanceSettings /> : <h1>Library</h1>}
            </AppearanceProvider>
          </StrictMode>,
        ),
      );
    const choose = async (name: string) => {
      const option = [...window.document.querySelectorAll('label')].find((label) => label.textContent === name);
      if (!option) throw new Error('Missing option ' + name);
      await act(async () => option.click());
    };
    html.classList.add('desktop-test');
    await show(1);
    expect(html.className).toBe('desktop-test');
    expect(html.dataset.coverSize).toBe('standard');
    expect(html.hasAttribute('data-reduce-motion')).toBe(false);
    expect(window.localStorage.getItem(key)).toBeNull();
    await choose('Light');
    expect(html.classList.contains('light')).toBe(true);
    await choose('Dark');
    await choose('Large');
    await choose('Reduce cover motion');
    await show(1, false);
    expect(html.className).toBe('desktop-test dark');
    expect(html.dataset.coverSize).toBe('large');
    expect(html.hasAttribute('data-reduce-motion')).toBe(true);

    await show(2);
    const selected = [...window.document.querySelectorAll('[role="radio"][aria-checked="true"]')];
    expect(selected.map((item) => item.closest('label')?.textContent)).toEqual(['Dark', 'Large']);
    expect(window.document.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('true');
    await choose('System');
    await choose('Small');
    await choose('Reduce cover motion');
    await show(3, false);
    expect(html.className).toBe('desktop-test');
    expect(html.dataset.coverSize).toBe('small');
    expect(html.hasAttribute('data-reduce-motion')).toBe(false);
  }));

test('malformed appearance values fall back independently and inaccessible storage keeps changes in memory', () =>
  withDesktop(async ({ root, window, text }) => {
    const { AppearanceProvider, AppearanceSettings } = await import('./appearance');
    const html = window.document.documentElement;
    const show = (session: number) =>
      act(async () =>
        root.render(
          <AppearanceProvider key={session}>
            <AppearanceSettings />
          </AppearanceProvider>,
        ),
      );
    window.localStorage.setItem(key, '{');
    await show(1);
    expect(html.dataset.coverSize).toBe('standard');
    window.localStorage.setItem(key, JSON.stringify({ theme: 'dark light', coverSize: 'large', reduceMotion: 'true' }));
    await show(2);
    expect(html.dataset.coverSize).toBe('large');
    expect(html.hasAttribute('data-reduce-motion')).toBe(false);
    expect(html.className).toBe('');
    window.localStorage.setItem(key, JSON.stringify({ theme: 'dark', coverSize: ['small'] }));
    await show(3);
    expect(html.dataset.coverSize).toBe('standard');
    expect(html.className).toBe('dark');

    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get: () => {
        throw new Error('Unavailable');
      },
    });
    await show(4);
    expect(html.className).toBe('');
    const light = [...window.document.querySelectorAll('label')].find((label) => label.textContent === 'Light')!;
    await act(async () => light.click());
    expect(html.className).toBe('light');
    expect(text()).toContain('Changes apply until you close');
  }));
