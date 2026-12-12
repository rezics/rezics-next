import { installReactGlobals } from './support/dom-globals.ts';
import { expect, test } from 'bun:test';
import { dirname } from 'node:path';
import { UI_LOCALES } from '@rezics/composition';
import { act } from 'react';
import type { CoverSummary } from '@rezics/ui/cover';

const picture = (media: string): CoverSummary => ({
  media,
  width: 4,
  height: 6,
  placeholder: { thumbhash: '', color: '#456' },
  variants: [{ format: 'webp', width: 240 }],
  focalPoint: null,
  credit: null,
});

test('cover replacement focuses the displayed-locale subject cover group and leaves the previous viewer closed', async () => {
  const { Window } = await import(
    Bun.resolveSync('happy-dom', dirname(Bun.resolveSync('@puckeditor/core', import.meta.dir)))
  );
  const window = new Window({ url: 'https://site.test/en/subjects/book', width: 1280 });
  const image = window.HTMLImageElement.prototype;
  Object.defineProperty(image, 'complete', { configurable: true, get: () => false });
  const dispatch = image.dispatchEvent;
  image.dispatchEvent = function (event: Event) {
    if (event.type === 'error' || event.type === 'load') return true;
    return dispatch.call(this, event);
  };
  const restoreDomGlobals = installReactGlobals(
    window,
    {
      HTMLButtonElement: window.HTMLButtonElement,
      Document: window.Document,
      DocumentFragment: window.DocumentFragment,
      MutationObserver: window.MutationObserver,
      Event: window.Event,
      FocusEvent: window.FocusEvent,
      MouseEvent: window.MouseEvent,
      PointerEvent: window.PointerEvent,
      getComputedStyle: window.getComputedStyle.bind(window),
      requestAnimationFrame: window.requestAnimationFrame.bind(window),
      cancelAnimationFrame: window.cancelAnimationFrame.bind(window),
    },
    { preserveWritability: true },
  );
  const [{ createRoot }, { SubjectPageCover }, { m }] = await Promise.all([
    import('react-dom/client'),
    import('../src/features/pages/subject-page-cover'),
    import('../src/paraglide/messages.js'),
  ]);
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const root = createRoot(host);
  const src = (media: string, format: 'avif' | 'webp', width: number) =>
    `https://media.test/${media}/${format}/${width}`;
  const render = (title: string, media: string, locale: (typeof UI_LOCALES)[number]) =>
    act(async () => {
      root.render(
        <SubjectPageCover
          subject={{ id: 'subject', title, types: ['schema:Book'] }}
          cover={picture(media)}
          size="lg"
          src={src}
          suitability="blur"
          labels={{}}
          title={title}
          via="via"
          openLabel={`Open cover: ${title}`}
          closeLabel="Close cover"
          locale={locale}
        />,
      );
    });
  try {
    for (const locale of UI_LOCALES) {
      const title = `Current ${locale}`;
      await render('Previous', 'media-a', locale);
      await act(async () => {
        host.querySelector('button')!.click();
      });
      expect(window.document.querySelector('[data-slot="cover-viewer-image"]')?.getAttribute('src')).toContain(
        'media-a',
      );
      await render(title, 'media-b', locale);
      const group = host.querySelector<HTMLElement>('[role="group"]')!;
      const name = m.subject_cover_group({ title }, { locale });
      expect(group.getAttribute('aria-label')).toBe(name);
      if (locale !== 'en') expect(name).not.toBe(`${title} cover`);
      expect(window.document.activeElement).toBe(group);
      expect(window.document.querySelector('[data-slot="cover-viewer-image"]')).toBeNull();
      expect([...host.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual([
        expect.stringContaining('media-b'),
      ]);
    }
  } finally {
    await act(async () => root.unmount());
    restoreDomGlobals();
    await window.happyDOM.close();
  }
});
