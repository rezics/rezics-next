import { expect, test } from 'bun:test';
import { deflateRawSync } from 'node:zlib';
import { documentText, serializeDocument } from '@rezics/document';
import { Window } from 'happy-dom';
import { hostedImportLimits, previewHostedImport } from './hosted-import-preview';

async function withXml<T>(operation: () => Promise<T>): Promise<T> {
  const window = new Window();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'DOMParser');
  Object.defineProperty(globalThis, 'DOMParser', { configurable: true, value: window.DOMParser });
  try {
    return await operation();
  } finally {
    if (previous) Object.defineProperty(globalThis, 'DOMParser', previous);
    else Reflect.deleteProperty(globalThis, 'DOMParser');
    await window.happyDOM.abort();
  }
}

function zip(files: Record<string, string>, declaredLength?: { path: string; size: number }) {
  const encoder = new TextEncoder();
  const entries = Object.entries(files).map(([path, value]) => {
    const name = encoder.encode(path);
    const body = encoder.encode(value);
    const method = path === 'mimetype' ? 0 : 8;
    const compressed = method === 8 ? deflateRawSync(body) : body;
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let index = 0; index < 8; index++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    return {
      name,
      method,
      compressed,
      crc: crc ^ 0xffffffff,
      size: declaredLength?.path === path ? declaredLength.size : body.length,
    };
  });
  const cent = entries.reduce((size, { name, compressed }) => size + 30 + name.length + compressed.length, 0);
  const end = cent + entries.reduce((size, { name }) => size + 46 + name.length, 0);
  const bytes = new Uint8Array(end + 22);
  const data = new DataView(bytes.buffer);
  const u16 = (offset: number, value: number) => data.setUint16(offset, value, true);
  const u32 = (offset: number, value: number) => data.setUint32(offset, value, true);
  let local = 0;
  let central = cent;
  for (const { name, method, compressed, crc, size } of entries) {
    u32(local, 0x04034b50);
    u16(local + 4, 20);
    u16(local + 8, method);
    u32(local + 14, crc);
    u32(local + 18, compressed.length);
    u32(local + 22, size);
    u16(local + 26, name.length);
    bytes.set(name, local + 30);
    bytes.set(compressed, local + 30 + name.length);
    u32(central, 0x02014b50);
    u16(central + 6, 20);
    u16(central + 10, method);
    u32(central + 16, crc);
    u32(central + 20, compressed.length);
    u32(central + 24, size);
    u16(central + 28, name.length);
    u32(central + 42, local);
    bytes.set(name, central + 46);
    local += 30 + name.length + compressed.length;
    central += 46 + name.length;
  }
  u32(end, 0x06054b50);
  u16(end + 8, entries.length);
  u16(end + 10, entries.length);
  u32(end + 12, end - cent);
  u32(end + 16, cent);
  return bytes;
}

const chapter = (title: string, content: string) =>
  `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title></head><body>${content}</body></html>`;
const files = {
  mimetype: 'application/epub+zip',
  'META-INF/container.xml':
    '<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>',
  'book/book.opf': `<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Bound book</dc:title><dc:language>en-us</dc:language></metadata>
    <manifest><item id="a" href="Chapter%201.xhtml" media-type="application/xhtml+xml"/>
    <item id="b" href="b.xhtml" media-type="application/xhtml+xml"/>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="asset" href="image.jpg" media-type="image/jpeg"/></manifest>
    <spine><itemref idref="b"/><itemref idref="a"/></spine></package>`,
  'book/Chapter 1.xhtml': chapter('Original', '<p>Second body</p>'),
  'book/b.xhtml': chapter(
    'First body title',
    '<p lang="ja"><ruby>海<rt>うみ</rt></ruby> <em>story</em><img src="https://invalid.test/device-secret" alt="wave"/><a href="cross.xhtml"> local link</a></p><script>private active markup</script>',
  ),
  'book/nav.xhtml': chapter(
    'Nav',
    '<nav epub:type="toc"><ol><li><a href="Chapter%201.xhtml">Second</a></li><li><a href="b.xhtml#first">First</a></li></ol></nav>',
  ),
  'book/image.jpg': 'unused media'.repeat(110_000),
};

test('previews a complete compressed EPUB in spine order, with navigation labels and inert media and language cues', () =>
  withXml(async () => {
    const preview = await previewHostedImport([new File([zip(files)], 'book.epub')]);
    expect(preview).toMatchObject({
      format: 'epub',
      title: 'Bound book',
      language: 'en-US',
      notices: [{ kind: 'media', value: 'image/jpeg' }],
    });
    expect(preview.chapters.map(({ source, title }) => ({ source, title }))).toEqual([
      { source: 'book/b.xhtml', title: 'First' },
      { source: 'book/Chapter 1.xhtml', title: 'Second' },
    ]);
    const first = preview.chapters[0]!;
    expect(first.document.profile).toBe('text');
    expect(first.notices).toContainEqual({ kind: 'language', value: 'ja' });
    expect(first.notices).toContainEqual({ kind: 'media', value: 'img' });
    expect(first.document.doc.content?.[0]?.attrs?.lang).toBe('ja');
    const canonical = serializeDocument(first.document);
    expect(canonical).toContain('うみ');
    expect(documentText(first.document)).toContain('wave');
    expect(canonical).not.toContain('device-secret');
    expect(canonical).not.toContain('private active markup');
  }));

test('EPUB preserves references and moves detached footnotes after the chapter in source order', () =>
  withXml(async () => {
    const content = [
      '<p>A <a href="https://example.test/map">map</a><a epub:type="noteref" href="#north">1</a></p>',
      '<aside epub:type="footnote" id="north"><p>North bank</p></aside>',
      '<p>Cross the river<a epub:type="noteref" href="#south">2</a></p>',
      '<aside epub:type="footnote" id="south"><p>South bank</p></aside>',
    ].join('');
    const archive = zip({ ...files, 'book/b.xhtml': chapter('Crossing', content) });
    const preview = await previewHostedImport([new File([archive], 'notes.epub')]);
    const first = preview.chapters[0]!.document;
    const blocks = first.doc.content ?? [];
    expect(blocks.map((node) => node.type)).toEqual([
      'paragraph',
      'paragraph',
      'footnoteDefinition',
      'footnoteDefinition',
    ]);
    expect(blocks.slice(2).map((node) => node.attrs?.label)).toEqual(['north', 'south']);
    const references = blocks.flatMap(
      (node) => node.content?.filter((item) => item.type === 'footnoteReference') ?? [],
    );
    expect(references.map((node) => node.attrs?.label)).toEqual(['north', 'south']);
    expect(serializeDocument(first)).toContain('https://example.test/map');
    expect(documentText(first)).toContain('North bank');
    expect(documentText(first)).toContain('South bank');
  }));

test('previews separately chosen Markdown chapters using canonical body snapshots and selected order', async () => {
  const preview = await previewHostedImport([
    new File(
      [
        '---\ntitle: Second source\nlang: zh-hant\n---\n# Body heading\n\n**Sea** ![wave](wave.jpg) [safe](https://example.test) [local](b.md)',
      ],
      '02.md',
    ),
    new File(['## Opening\n\nThe first written chapter.'], '01.markdown'),
    new File(['## A >!secret **ending**!<\n\nThe final chapter.'], 'Finale.md'),
  ]);
  expect(preview.chapters.map(({ source, title, language }) => ({ source, title, language }))).toEqual([
    { source: '02.md', title: 'Second source', language: 'zh-Hant' },
    { source: '01.markdown', title: 'Opening', language: null },
    { source: 'Finale.md', title: 'Finale', language: null },
  ]);
  expect(documentText(preview.chapters[2]!.document)).toContain('secret ending');
  expect(serializeDocument(preview.chapters[2]!.document)).toContain('"spoiler"');
  const first = preview.chapters[0]!;
  expect(first.document.profile).toBe('text');
  expect(first.notices).toEqual([
    { kind: 'media', value: '1' },
    { kind: 'link', value: '1' },
  ]);
  const canonical = serializeDocument(first.document);
  expect(canonical).toContain('https://example.test');
  expect(canonical).not.toContain('b.md');
  expect(canonical).not.toContain('wave.jpg');
  expect(documentText(first.document)).toContain('wave');
});

test('refuses a source bound, a false expansion size, encrypted text and an escaping spine path', () =>
  withXml(async () => {
    await expect(
      previewHostedImport([new File([new Uint8Array(hostedImportLimits.sourceBytes + 1)], 'huge.md')]),
    ).rejects.toMatchObject({ code: 'limit' });
    const falseSize = zip(files, { path: 'book/b.xhtml', size: 2 });
    await expect(previewHostedImport([new File([falseSize], 'size.epub')])).rejects.toMatchObject({ code: 'invalid' });
    const encrypted = zip({
      ...files,
      'META-INF/encryption.xml':
        '<encryption><EncryptedData><EncryptionMethod Algorithm="cipher"/><CipherData><CipherReference URI="book/b.xhtml"/></CipherData></EncryptedData></encryption>',
    });
    await expect(previewHostedImport([new File([encrypted], 'protected.epub')])).rejects.toMatchObject({
      code: 'unsupported',
    });
    const escaping = zip({
      ...files,
      'book/book.opf': files['book/book.opf'].replace('href="b.xhtml"', 'href="%2e%2e/%2e%2e/b.xhtml"'),
    });
    await expect(previewHostedImport([new File([escaping], 'escape.epub')])).rejects.toMatchObject({ code: 'invalid' });
  }));
