import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'bun:test';
import {
  Cover,
  coverRatio,
  placeholderColors,
  sharedRatio,
  type CoverRatio,
  type CoverSize,
  type CoverSubject,
  type CoverSummary,
} from '../src/components/cover.tsx';

const sizes: CoverSize[] = ['xs', 'sm', 'md', 'lg', 'xl', 'fill'];
const widths = { xs: 48, sm: 96, md: 160, lg: 240, xl: 320 } as const;

const book: CoverSubject = {
  id: '0192-book',
  title: 'The Wind-Up Bird Chronicle',
  types: ['schema:Book', 'schema:CreativeWork', 'schema:Thing'],
  byline: 'Haruki Murakami',
};
const person: CoverSubject = { id: '0192-person', title: 'Kaori Miyazono', types: ['wd:Q95074', 'schema:Thing'] };

const summary = (overrides: Partial<CoverSummary> = {}): CoverSummary => ({
  media: 'm1',
  width: 1200,
  height: 1800,
  placeholder: { thumbhash: '3PcNNYSFeXh/b4B8d3h4eoiHCHxIB3AA', color: '#5a4632' },
  variants: [
    { format: 'avif', width: 320 },
    { format: 'avif', width: 640 },
    { format: 'webp', width: 320 },
    { format: 'webp', width: 640 },
  ],
  focalPoint: null,
  credit: {
    rightsHolder: 'Shinchosha',
    via: { name: 'Open Library', url: 'https://openlibrary.org/' },
    license: 'All rights reserved',
  },
  ...overrides,
});

const src = (media: string, format: 'avif' | 'webp', width: number) => `/media/${media}.${format}?w=${width}`;

type Props = Omit<Parameters<typeof Cover>[0], 'src' | 'size'> & { size?: CoverSize };
const render = (props: Props) => renderToStaticMarkup(createElement(Cover, { size: 'md', src, ...props }));
const tag = (html: string, name: string) => html.match(new RegExp(`<${name}\\b[^>]*>`))?.[0] ?? '';
const attr = (element: string, name: string) =>
  element.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]?.replaceAll('&amp;', '&');

const channel = (value: number) => {
  const unit = value / 255;
  return unit <= 0.04045 ? unit / 12.92 : ((unit + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex: string) => {
  const [red, green, blue] = [1, 3, 5].map((start) => channel(Number.parseInt(hex.slice(start, start + 2), 16)));
  return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
};
const contrast = (first: string, second: string) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
};

test('a directly supplied invalid frame ratio falls back to the portrait default', () => {
  for (const ratio of ['0:1', '65:1', '1.5:2', 'portrait'] as CoverRatio[]) {
    expect(attr(tag(render({ subject: book, cover: null, ratio }), 'div'), 'data-ratio')).toBe('5:7');
    expect(attr(tag(render({ subject: person, cover: null, ratio }), 'div'), 'data-ratio')).toBe('5:7');
  }
});

test('loading and missing artwork reserve the same named frame', () => {
  for (const size of sizes) {
    for (const cover of [null, summary()]) {
      const html = render({ subject: book, cover, size });
      const frame = tag(html, 'div');
      expect(attr(frame, 'data-state')).toBe(cover ? 'loading' : 'placeholder');
      expect(attr(frame, 'data-ratio')).toBe('5:7');
      expect(attr(frame, 'style')).toContain(size === 'fill' ? 'width:100%' : `width:${widths[size]}px`);
      expect(html).toContain(`--ratio:${5 / 7}`);
    }
  }
  expect(attr(tag(render({ subject: book, cover: null, ratio: '1:1' }), 'div'), 'data-ratio')).toBe('1:1');
});

test('a missing cover shows the title and optional byline, with a named icon at xs', () => {
  for (const size of ['sm', 'md', 'lg', 'xl'] as const) {
    const html = render({ subject: book, cover: null, size });
    expect(html).toContain('The Wind-Up Bird Chronicle');
    expect(html).toContain('Haruki Murakami');
    expect(html).not.toContain('<svg');
    expect(html).not.toContain('<img');
    // The title uses the Work title face and the byline the interface face.
    expect(html).toMatch(/font-work-title[^>]*>The Wind-Up Bird Chronicle</);
    expect(html).toMatch(/font-sans[^>]*>Haruki Murakami</);
  }
  // A summary with no variants has nothing to show: the same placeholder.
  const empty = render({ subject: book, cover: summary({ variants: [] }) });
  expect(empty).toContain('Haruki Murakami');
  expect(empty).not.toContain('<img');
  const unresolved = renderToStaticMarkup(
    createElement(Cover, { subject: book, cover: summary(), size: 'fill', src: () => '' }),
  );
  expect(unresolved).toContain('data-state="placeholder"');
  expect(unresolved).not.toMatch(/<(?:img|picture|source)\b/);
  // A title with long CJK text keeps the title, and the byline is optional.
  const cjk = render({
    subject: { id: 'cjk', title: '吾輩は猫である 夏目漱石全集 第一巻', types: ['schema:Book'] },
    cover: null,
  });
  expect(cjk).toContain('吾輩は猫である 夏目漱石全集 第一巻');
  // Below 64 px the placeholder shows a neutral image icon, with the title as its accessible name.
  const small = render({ subject: book, cover: null, size: 'xs' });
  expect(small.match(/data-slot="cover-placeholder-icon"/g)).toHaveLength(1);
  expect(small).not.toContain('data-slot="cover-placeholder-title"');
  expect(small).not.toContain('>TW<');
  expect(small).toContain('aria-label="The Wind-Up Bird Chronicle"');
  expect(small).toContain('<svg');
});

test('placeholder colours depend on identity and keep text contrast across sizes', () => {
  const first = placeholderColors(book);
  const renamed = { ...book, title: 'Another title', byline: undefined, types: ['schema:Person'] };
  expect(placeholderColors(renamed)).toEqual(first);
  for (const size of sizes) {
    const html = render({ subject: book, cover: null, size });
    expect(html).toContain(`background-color:${first.background}`);
    expect(html).toContain(`color:${first.foreground}`);
  }

  const seen = new Set<string>();
  for (let index = 0; index < 400; index++) {
    const colors = placeholderColors({ id: `subject-${index}`, types: book.types });
    if (seen.has(colors.background)) continue;
    seen.add(colors.background);
    expect(contrast(colors.foreground, colors.background), colors.background).toBeGreaterThanOrEqual(4.5);
  }
  expect(seen.size).toBeGreaterThan(8);
});

test('picture sources prefer AVIF and use the supplied widths and named size', () => {
  const html = render({ subject: book, cover: summary(), size: 'md' });
  const picture = html.slice(html.indexOf('<picture'), html.indexOf('</picture>'));
  const sources = [...picture.matchAll(/<source\b[^>]*>/g)].map((match) => match[0]);
  expect(sources).toHaveLength(2);
  expect(attr(sources[0]!, 'type')).toBe('image/avif');
  expect(attr(sources[1]!, 'type')).toBe('image/webp');
  expect(attr(sources[0]!, 'srcSet')).toBe('/media/m1.avif?w=320 320w, /media/m1.avif?w=640 640w');
  expect(attr(sources[1]!, 'srcSet')).toBe('/media/m1.webp?w=320 320w, /media/m1.webp?w=640 640w');
  expect(attr(sources[0]!, 'sizes')).toBe('160px');
  const image = tag(picture, 'img');
  expect(attr(image, 'srcSet')).toBe(attr(sources[1]!, 'srcSet'));
  expect(attr(image, 'src')).toBe('/media/m1.webp?w=640');
  expect(attr(image, 'width')).toBe('160');
  expect(attr(image, 'height')).toBe('224');
  for (const size of ['xs', 'sm', 'md', 'lg', 'xl'] as const) {
    expect(attr(tag(render({ subject: book, cover: summary(), size }), 'source'), 'sizes')).toBe(`${widths[size]}px`);
  }
  expect(attr(tag(render({ subject: book, cover: summary(), size: 'fill' }), 'source'), 'sizes')).toBe('100vw');
  // Only the formats the kernel returned are offered, and the site builds every address.
  const webpOnly = render({ subject: book, cover: summary({ variants: [{ format: 'webp', width: 320 }] }) });
  expect(webpOnly).not.toContain('image/avif');
  expect(webpOnly).toContain('/media/m1.webp?w=320 320w');
  expect(attr(tag(webpOnly, 'img'), 'src')).toBe('/media/m1.webp?w=320');
});

test('the 15% fit rule keeps mismatched art whole and respects portrait and supplied focal points', () => {
  const fit = (cover: CoverSummary, subject: CoverSubject = book) => {
    const html = render({ subject, cover });
    return { html, frame: tag(html, 'div'), image: tag(html, 'img') };
  };
  for (const [width, height] of [
    [1200, 1800],
    [1000, 1500],
    [740, 1000],
    [760, 1000],
    [800, 1000],
  ] as const) {
    const { frame, image } = fit(summary({ width, height }));
    expect(attr(image, 'class'), `${width}x${height}`).toContain('object-cover');
    expect(attr(frame, 'data-fit')).toBe('cover');
  }
  for (const [width, height] of [
    [1800, 1200],
    [1000, 1000],
    [500, 1000],
    [600, 1000],
  ] as const) {
    const { html, frame, image } = fit(summary({ width, height }));
    expect(attr(image, 'class'), `${width}x${height}`).toContain('object-contain');
    expect(attr(frame, 'data-fit')).toBe('contain');
    expect(html).toContain('data-slot="cover-backdrop"');
    expect(html).toContain('background-color:#5a4632');
  }
  const portrait = fit(summary({ width: 900, height: 1200 }), person);
  expect(attr(portrait.image, 'style')).toContain('object-position:top');
  const tall = fit(summary({ width: 780, height: 1000 }), person);
  expect(attr(tall.image, 'class')).toContain('object-cover');
  expect(attr(tall.image, 'style')).toContain('object-position:top');
  // Other images keep their stored focal point, or the centre.
  expect(attr(fit(summary({ focalPoint: { x: 0.25, y: 0.75 } })).image, 'style')).toContain('object-position:25% 75%');
  expect(attr(fit(summary()).image, 'style')).toContain('object-position:50% 50%');
});

test('withheld artwork stays behind a localized reveal control unless the viewer opts in', () => {
  const withheld = summary({ withheld: 'suitability' });
  for (const suitability of [undefined, 'blur' as const]) {
    const html = render({ subject: book, cover: withheld, suitability });
    const frame = tag(html, 'div');
    expect(attr(frame, 'data-state')).toBe('withheld');
    expect(html).toContain('Sensitive cover');
    expect(html).toContain('<button');
    expect(html).toContain('Show cover');
    expect(html).toContain('blur');
    // No image byte is requested until the viewer reveals it.
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<picture');
  }
  const shown = render({ subject: book, cover: withheld, suitability: 'show' });
  expect(shown).toContain('<img');
  expect(shown).not.toContain('<button');
  expect(shown).not.toContain('Sensitive cover');
  // The labels can be localized by the site.
  expect(render({ subject: book, cover: withheld, labels: { withheld: '敏感封面', reveal: '顯示封面' } })).toContain(
    '顯示封面',
  );
});

test('decorative covers are silent and only page artwork loads eagerly at high priority', () => {
  const alt = (props: Props) => attr(tag(render({ subject: book, cover: summary(), ...props }), 'img'), 'alt');
  expect(alt({})).toBe('The Wind-Up Bird Chronicle');
  expect(alt({ decorative: true })).toBe('');
  const page = tag(render({ subject: book, cover: summary(), priority: true }), 'img');
  expect(attr(page, 'loading')).toBe('eager');
  expect(attr(page, 'fetchPriority')).toBe('high');
  const other = tag(render({ subject: book, cover: summary() }), 'img');
  expect(attr(other, 'loading')).toBe('lazy');
  expect(attr(other, 'fetchPriority')).not.toBe('high');
  expect(attr(other, 'decoding')).toBe('async');
  // A decorative placeholder is hidden from assistive technology; a named one is an image with the title.
  const hidden = tag(render({ subject: book, cover: null, decorative: true }), 'div');
  expect(attr(hidden, 'aria-hidden')).toBe('true');
  const named = render({ subject: book, cover: null });
  expect(attr(tag(named, 'div'), 'role')).toBe('img');
  expect(attr(tag(named, 'div'), 'aria-label')).toBe('The Wind-Up Bird Chronicle');
});

test('Cover never renders a credit caption or credit control at any size', () => {
  for (const size of ['xs', 'sm', 'md', 'lg', 'xl', 'fill'] as const) {
    const html = render({
      subject: book,
      cover: summary(),
      size,
      action: { label: 'Open cover', onActivate: () => undefined },
    });
    expect(html).not.toContain('Shinchosha');
    expect(html).not.toContain('Open Library');
    expect(html).not.toContain('Cover credit');
    expect(html).not.toContain('<figcaption');
  }
});

test('empty and mixed rails share the portrait default and accept an explicit composition ratio', () => {
  expect(coverRatio([])).toBe('5:7');
  expect(sharedRatio([])).toBe('5:7');
  expect(sharedRatio([person])).toBe('5:7');
  expect(sharedRatio([book, person])).toBe('5:7');
  expect(attr(tag(render({ subject: person, cover: null, ratio: '2:3' }), 'div'), 'data-ratio')).toBe('2:3');
});
