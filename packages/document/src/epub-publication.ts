// SPDX-License-Identifier: Apache-2.0
import { strToU8, zipSync } from 'fflate';
import type { DocumentNode, DocumentSnapshot } from './snapshot.ts';

export type EpubEntry =
  | Readonly<{ kind: 'part'; title: string; children: readonly EpubEntry[] }>
  | Readonly<{ kind: 'chapter'; title: string; language: string; document: DocumentSnapshot }>;

export type EpubPublication = Readonly<{
  identifier: string;
  title: string;
  language: string;
  rights: string;
  contents: readonly EpubEntry[];
}>;

const blockTags: Readonly<Record<string, string>> = {
  paragraph: 'p',
  blockquote: 'blockquote',
  bulletList: 'ul',
  listItem: 'li',
};
const markTags: Readonly<Record<string, string>> = {
  bold: 'strong',
  italic: 'em',
  underline: 'u',
  strike: 's',
  superscript: 'sup',
  subscript: 'sub',
  code: 'code',
};
const declaration = '<?xml version="1.0" encoding="UTF-8"?>';
const maxArchiveBytes = 4 * 1024 * 1024;
const mediaType = 'application/epub+zip';

export class UnsupportedEpubContent extends Error {}

function xml(value: string): string {
  if (/[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value))
    throw new UnsupportedEpubContent('Invalid XML character');
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replaceAll('\r', '&#13;');
}

function attribute(name: string, value: unknown): string {
  return typeof value === 'string' && value ? ` ${name}="${xml(value)}"` : '';
}

function languageAttributes(attrs: Record<string, unknown> | undefined): string {
  return attribute('lang', attrs?.lang) + attribute('xml:lang', attrs?.lang) + attribute('dir', attrs?.dir);
}

function linkHref(value: unknown): string {
  if (typeof value === 'string' && /^https?:\/\//i.test(value)) {
    const url = URL.parse(value);
    if (url && !url.username && !url.password) return url.href;
  }
  throw new UnsupportedEpubContent('Unsupported link');
}

function renderNode(node: DocumentNode): string {
  const children = (node.content ?? []).map(renderNode).join('');
  const attrs = languageAttributes(node.attrs);
  const element = (tag: string, content = children, extra = '') => `<${tag}${attrs}${extra}>${content}</${tag}>`;
  const standard = Object.hasOwn(blockTags, node.type) ? blockTags[node.type] : undefined;
  if (standard) return element(standard);
  switch (node.type) {
    case 'doc':
      return children;
    case 'heading': {
      const level = node.attrs?.level ?? 1;
      if (typeof level !== 'number' || !Number.isInteger(level) || level < 1 || level > 6)
        throw new UnsupportedEpubContent('Invalid heading level');
      return element(`h${level}`);
    }
    case 'orderedList': {
      const start = node.attrs?.start;
      return element('ol', children, typeof start === 'number' ? ` start="${start}"` : '');
    }
    case 'codeBlock':
      return element('pre', `<code>${children}</code>`);
    case 'horizontalRule':
      return `<hr${attrs}/>`;
    case 'hardBreak':
      return '<br/>';
    case 'ruby':
      return element('ruby', `${children}<rt>${xml(String(node.attrs?.rt ?? ''))}</rt>`);
    case 'footnoteReference': {
      const label = xml(String(node.attrs?.label));
      return `<sup><a epub:type="noteref" href="#note-${label}">${label}</a></sup>`;
    }
    case 'footnoteDefinition': {
      const label = xml(String(node.attrs?.label));
      return element('aside', `<p>${label}</p>${children}`, ` epub:type="footnote" id="note-${label}"`);
    }
    case 'text':
      return (node.marks ?? []).reduce(
        (body, mark) => {
          const tag = Object.hasOwn(markTags, mark.type) ? markTags[mark.type] : undefined;
          if (tag) return `<${tag}>${body}</${tag}>`;
          if (mark.type === 'link')
            return `<a href="${xml(linkHref(mark.attrs?.href))}"${attribute('title', mark.attrs?.title)}>${body}</a>`;
          if (mark.type === 'language') return `<span${languageAttributes(mark.attrs)}>${body}</span>`;
          throw new UnsupportedEpubContent('Unsupported text mark');
        },
        xml(node.text ?? ''),
      );
    default:
      throw new UnsupportedEpubContent('Unsupported document node');
  }
}

function xhtml(title: string, language: string, content: string): string {
  return `${declaration}
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xml(language)}" xml:lang="${xml(language)}">
<head><title>${xml(title)}</title></head><body>${content}</body></html>`;
}

/** Validate the exact stored archive budget without allocating a ZIP or computing entry CRCs. */
export function prepareTextEpub(publication: EpubPublication) {
  const files: Record<string, Uint8Array> = {
    mimetype: strToU8(mediaType),
    'META-INF/container.xml': strToU8(`${declaration}
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles>
<rootfile full-path="EPUB/package.opf" media-type="application/oebps-package+xml"/>
</rootfiles></container>`),
  };
  let bytes = 0;
  const chapters: string[] = [];
  const navigation = (entries: readonly EpubEntry[]): string => {
    const items = entries
      .map((entry) => {
        if (!entry.title.trim()) throw new UnsupportedEpubContent('Empty contents title');
        const title = xml(entry.title);
        if (entry.kind === 'part') {
          const nested = navigation(entry.children);
          return nested ? `<li><span>${title}</span>${nested}</li>` : '';
        }
        if (entry.document.profile !== 'text') throw new UnsupportedEpubContent('Non-text document');
        const file = `chapter-${chapters.length + 1}.xhtml`;
        const body = strToU8(xhtml(entry.title, entry.language, `<h1>${title}</h1>${renderNode(entry.document.doc)}`));
        bytes += body.length;
        if (bytes > maxArchiveBytes) throw new UnsupportedEpubContent('Publication exceeds the EPUB size limit');
        chapters.push(file);
        files[`EPUB/${file}`] = body;
        return `<li><a href="${file}">${title}</a></li>`;
      })
      .join('');
    return items ? `<ol>${items}</ol>` : '';
  };
  const toc = navigation(publication.contents);
  if (!chapters.length) throw new UnsupportedEpubContent('Publication has no chapters');
  const now = new Date();
  files['EPUB/navigation.xhtml'] = strToU8(
    xhtml(publication.title, publication.language, `<nav epub:type="toc" id="toc">${toc}</nav>`),
  );
  files['EPUB/package.opf'] = strToU8(`${declaration}
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="release">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="release">${xml(publication.identifier)}</dc:identifier>
<dc:title>${xml(publication.title)}</dc:title>
<dc:language>${xml(publication.language)}</dc:language>
<dc:rights>${xml(publication.rights)}</dc:rights>
<meta property="dcterms:modified">${now.toISOString().replace(/\.\d{3}Z$/, 'Z')}</meta>
</metadata>
<manifest>
<item id="navigation" href="navigation.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${chapters.map((file, index) => `<item id="c${index + 1}" href="${file}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine>${chapters.map((_, index) => `<itemref idref="c${index + 1}"/>`).join('')}</spine>
</package>`);
  // Fixed ASCII paths, no extras or comments. Each name occurs in both ZIP headers.
  let storedBytes = 22;
  for (const [name, data] of Object.entries(files)) storedBytes += 30 + 46 + 2 * name.length + data.length;
  if (storedBytes > maxArchiveBytes) throw new UnsupportedEpubContent('Publication exceeds the EPUB size limit');
  return { files, now, storedBytes };
}

export function packageTextEpub({ files, now }: ReturnType<typeof prepareTextEpub>, compress = false) {
  // OCF requires the exact, uncompressed MIME entry first, with no ZIP extra fields.
  if (compress) {
    const compressed = zipSync({ ...files, mimetype: [files.mimetype!, { level: 0 }] }, { level: 6, mtime: now });
    if (compressed.byteLength <= maxArchiveBytes) return compressed;
  }
  const archive = zipSync(files, { level: 0, mtime: now });
  if (archive.byteLength > maxArchiveBytes) throw new UnsupportedEpubContent('Publication exceeds the EPUB size limit');
  return archive;
}

/** Package already-authorized text. Only opt into compression off the request thread. */
export function createTextEpub(publication: EpubPublication, compress = false) {
  return packageTextEpub(prepareTextEpub(publication), compress);
}
