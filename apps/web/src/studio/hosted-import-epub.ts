import { textSnapshotFromDom } from '@rezics/document';
import { HostedImportError, hostedImportLimits, openHostedEpubArchive, readUtf8 } from './hosted-import-archive';
import {
  hostedImportDocumentBudget,
  importHref,
  importLanguage,
  importTitle,
  noticesForHostedImport,
  type HostedImportChapter,
  type HostedImportPreview,
} from './hosted-import-format';

const xhtml = 'http://www.w3.org/1999/xhtml';
const xmlNamespace = 'http://www.w3.org/XML/1998/namespace';
const epubNamespace = 'http://www.idpf.org/2007/ops';
const dublinCore = 'http://purl.org/dc/elements/1.1/';
const allowedTags = new Set([
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'u',
  'ul',
]);
const wrappers = new Set(['article', 'aside', 'div', 'figcaption', 'figure', 'footer', 'header', 'main', 'section']);
const omittedTags = new Set([
  'base',
  'button',
  'form',
  'head',
  'iframe',
  'input',
  'link',
  'meta',
  'nav',
  'script',
  'style',
  'template',
]);
const mediaTags = new Set(['audio', 'embed', 'img', 'object', 'picture', 'source', 'svg', 'track', 'video']);
const direction = new Set(['ltr', 'rtl', 'auto']);

type FileEntry = { path: string | null; mediaType: string; properties: ReadonlySet<string> };
type ImportNoticeCollector = ReturnType<typeof noticesForHostedImport>;
function descendants(source: Element, name: string): Element[] {
  const out: Element[] = [];
  const pending: Element[] = Array.from(source.children).reverse();
  while (pending.length) {
    const element = pending.pop()!;
    if (element.localName === name) out.push(element);
    for (let next = element.lastElementChild; next; next = next.previousElementSibling) pending.push(next);
  }
  return out;
}
const child = (source: Element, name: string) =>
  Array.from(source.children).find((element) => element.localName === name);
const typeTokens = (element: Element) =>
  (element.getAttributeNS(epubNamespace, 'type') ?? element.getAttribute('epub:type') ?? '').trim().split(/\s+/u);
const languageOf = (element: Element) =>
  element.getAttributeNS(xmlNamespace, 'lang') ?? element.getAttribute('xml:lang') ?? element.getAttribute('lang');
const labelPattern = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/u;

// The parsed nodes can belong to a different document realm from the importer.
function isElement(node: Node): node is Element {
  return node.nodeType === 1;
}

function boundedXml(bytes: Uint8Array<ArrayBuffer>, parser: DOMParser): Element {
  let source = readUtf8(bytes);
  // Ignore EPUB 2 external doctypes while keeping markup-shaped text in the document body.
  const prolog = /\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->/uy;
  let start = 0;
  while (prolog.exec(source)) start = prolog.lastIndex;
  if (source.startsWith('<!DOCTYPE', start)) {
    const doctype = /<!DOCTYPE(?:[^"'<>[\]]|"[^"]*"|'[^']*')*>/uy;
    doctype.lastIndex = start;
    if (!doctype.exec(source)) throw new HostedImportError('unsupported');
    source = source.slice(0, start) + source.slice(doctype.lastIndex);
  }
  const root = parser.parseFromString(source, 'application/xml').documentElement;
  if (!root) throw new HostedImportError('invalid');
  let count = 0;
  const visit = (node: Node, depth: number) => {
    if (++count > hostedImportLimits.documentNodes || depth > hostedImportLimits.documentDepth)
      throw new HostedImportError('limit');
    if (isElement(node) && node.localName === 'parsererror') throw new HostedImportError('invalid');
    for (let next = node.firstChild; next; next = next.nextSibling) visit(next, depth + 1);
  };
  visit(root, 0);
  return root;
}

/** OCF references resolve relative to their containing file and may never leave the container. */
function localReference(base: string, href: string): string | null {
  const raw = href.split('#', 1)[0]!;
  if (!raw) return href.startsWith('#') && base ? base : null;
  if (/^[a-z][a-z\d+.-]*:|^\/|[?\\\u0000-\u0020\u007f]/iu.test(raw)) return null;
  const parts = base.split('/').slice(0, -1);
  for (const encoded of raw.split('/')) {
    let part: string;
    try {
      part = decodeURIComponent(encoded);
    } catch {
      return null;
    }
    if (!part || /[/\\\u0000-\u001f\u007f]/u.test(part)) return null;
    if (part === '..') {
      if (!parts.length) return null;
      parts.pop();
    } else if (part !== '.') parts.push(part);
  }
  return parts.join('/') || null;
}

function labelNavigation(root: Element, entry: FileEntry, labels: Map<string, string>) {
  const add = (href: string | null, value: string | null) => {
    const title = importTitle(value);
    const path = href ? localReference(entry.path!, href) : null;
    if (title && path && !labels.has(path)) labels.set(path, title);
  };
  if (entry.properties.has('nav')) {
    const toc = descendants(root, 'nav').find((nav) => typeTokens(nav).includes('toc'));
    if (toc) for (const link of descendants(toc, 'a')) add(link.getAttribute('href'), link.textContent);
  } else {
    for (const point of descendants(root, 'navPoint'))
      add(
        child(point, 'content')?.getAttribute('src') ?? null,
        child(child(point, 'navLabel') ?? point, 'text')?.textContent ?? null,
      );
  }
}

/** Build a detached allowlisted DOM. Uploaded nodes, resource attributes and CSS are never adopted. */
function chapterDom(
  body: Element,
  bookLanguage: string | null,
  notices: ImportNoticeCollector,
  parse: DOMParser,
): Element {
  const scratch = parse.parseFromString('<body></body>', 'text/html');
  const root = scratch.body;
  const noteLabels = new Set<string>();
  const notes: Element[] = [];
  const storedNotes = new Set<string>();
  for (const aside of descendants(body, 'aside')) {
    const id = aside.getAttribute('id');
    if (id && labelPattern.test(id) && typeTokens(aside).includes('footnote')) noteLabels.add(id);
  }
  const visit = (source: Node, parent: Element) => {
    if (source.nodeType === 3 || source.nodeType === 4) {
      parent.appendChild(scratch.createTextNode(source.nodeValue ?? ''));
      return;
    }
    if (!isElement(source)) return;
    const element = source;
    const tag = element.localName;
    if (mediaTags.has(tag)) {
      notices.add('media', tag);
      const alt =
        element.getAttribute('alt') || element.getAttribute('aria-label') || child(element, 'title')?.textContent;
      if (alt) parent.appendChild(scratch.createTextNode(alt));
      return;
    }
    if (omittedTags.has(tag)) {
      notices.add('markup', tag);
      return;
    }
    const lang = importLanguage(languageOf(element), notices);
    if (lang && lang !== bookLanguage) notices.add('language', lang);
    const dir = element.getAttribute('dir');
    const language = (target: Element) => {
      if (lang) target.setAttribute('lang', lang);
      if (dir && direction.has(dir)) target.setAttribute('dir', dir);
    };
    const children = (target: Element) => {
      for (let next = source.firstChild; next; next = next.nextSibling) visit(next, target);
    };
    if (tag === 'ruby') {
      const target = scratch.createElement('ruby');
      const reading = descendants(element, 'rt')
        .map((annotation) => annotation.textContent ?? '')
        .join(' ');
      target.setAttribute('data-ruby-reading', reading);
      language(target);
      for (let next = element.firstChild; next; next = next.nextSibling) {
        if (!isElement(next) || !['rt', 'rp', 'rtc'].includes(next.localName)) visit(next, target);
      }
      parent.appendChild(target);
      return;
    }
    if (tag === 'a') {
      const href = element.getAttribute('href');
      const label = href?.startsWith('#') && href.slice(1);
      if (label && noteLabels.has(label) && typeTokens(element).includes('noteref')) {
        const target = scratch.createElement('sup');
        target.setAttribute('data-footnote-reference', label);
        parent.appendChild(target);
        return;
      }
      const usable = importHref(href);
      if (!usable) {
        if (href) notices.add('link', 'omitted');
        children(parent);
        return;
      }
      const target = scratch.createElement('a');
      target.setAttribute('href', usable);
      language(target);
      children(target);
      parent.appendChild(target);
      return;
    }
    const id = element.getAttribute('id');
    if (tag === 'aside' && id && noteLabels.has(id) && !storedNotes.has(id)) {
      storedNotes.add(id);
      const target = scratch.createElement('aside');
      target.setAttribute('data-footnote-definition', id);
      language(target);
      children(target);
      notes.push(target);
      return;
    }
    const mapped = tag === 'del' || tag === 'strike' ? 's' : tag === 'td' || tag === 'th' ? 'p' : tag;
    if (allowedTags.has(mapped) || wrappers.has(mapped)) {
      const target = scratch.createElement(mapped);
      language(target);
      if (mapped === 'ol') {
        const start = Number(element.getAttribute('start'));
        if (Number.isSafeInteger(start) && start > 1) target.setAttribute('start', String(start));
      }
      children(target);
      parent.appendChild(target);
    } else {
      notices.add('markup', tag);
      children(parent);
    }
  };
  for (let next = body.firstChild; next; next = next.nextSibling) visit(next, root);
  for (const note of notes) root.appendChild(note);
  return root;
}

export async function previewHostedEpub(buffer: ArrayBuffer, signal?: AbortSignal): Promise<HostedImportPreview> {
  const archive = openHostedEpubArchive(buffer);
  const epubMimeType = await archive.read('mimetype', signal);
  if (epubMimeType.length !== 'application/epub+zip'.length || readUtf8(epubMimeType) !== 'application/epub+zip')
    throw new HostedImportError('unsupported');
  const parser = new DOMParser();
  const readXml = async (path: string) => boundedXml(await archive.read(path, signal), parser);
  const container = await readXml('META-INF/container.xml');
  const packageName = descendants(container, 'rootfile')
    .find((item) => item.getAttribute('media-type') === 'application/oebps-package+xml')
    ?.getAttribute('full-path');
  const packagePath = packageName ? localReference('', packageName) : null;
  if (container.localName !== 'container' || !packagePath) throw new HostedImportError('invalid');
  const book = await readXml(packagePath);
  if (book.localName !== 'package' || !['2.0', '3.0'].includes(book.getAttribute('version') ?? ''))
    throw new HostedImportError('unsupported');
  const metadata = child(book, 'metadata');
  const manifest = child(book, 'manifest');
  const spine = child(book, 'spine');
  if (!metadata || !manifest || !spine) throw new HostedImportError('invalid');
  const notices = noticesForHostedImport();
  const dublin = (name: string) => descendants(metadata, name).filter((item) => item.namespaceURI === dublinCore);
  const title = importTitle(dublin('title')[0]?.textContent);
  const languages = new Set(
    dublin('language')
      .map((item) => importLanguage(item.textContent, notices))
      .filter((value): value is string => value !== null),
  );
  const language = languages.size === 1 ? languages.values().next().value! : null;
  if (languages.size > 1) for (const key of languages) notices.add('language', key);
  const entries = new Map<string, FileEntry>();
  for (const item of Array.from(manifest.children)) {
    const id = item.getAttribute('id');
    const href = item.getAttribute('href');
    const mediaType = item.getAttribute('media-type');
    if (item.localName !== 'item' || !id || !href || !mediaType || entries.has(id))
      throw new HostedImportError('invalid');
    const path = localReference(packagePath, href);
    const properties = new Set((item.getAttribute('properties') ?? '').trim().split(/\s+/u));
    entries.set(id, { path, mediaType, properties });
    if (/^(audio|image|video)\//u.test(mediaType)) notices.add('media', mediaType);
  }
  if (archive.has('META-INF/encryption.xml')) {
    const encryption = await readXml('META-INF/encryption.xml');
    const fonts = new Set(
      Array.from(entries.values())
        .filter((entry) => /^(font\/|application\/(?:font|vnd\.ms-opentype|x-font))/u.test(entry.mediaType))
        .flatMap((entry) => (entry.path ? [entry.path] : [])),
    );
    for (const item of descendants(encryption, 'EncryptedData')) {
      const algorithm = child(item, 'EncryptionMethod')?.getAttribute('Algorithm');
      const uri = child(child(item, 'CipherData') ?? item, 'CipherReference')?.getAttribute('URI');
      if (
        !uri ||
        !algorithm ||
        !['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'].includes(algorithm) ||
        !fonts.has(localReference('', uri) ?? '')
      )
        throw new HostedImportError('unsupported');
    }
  }
  const refs = Array.from(spine.children);
  if (!refs.length) throw new HostedImportError('invalid');
  if (refs.length > hostedImportLimits.chapters) throw new HostedImportError('limit');
  const labels = new Map<string, string>();
  const nav = Array.from(entries.values()).find((entry) => entry.properties.has('nav'));
  const ncx = entries.get(spine.getAttribute('toc') ?? '');
  for (const entry of [nav, ncx]) if (entry?.path) labelNavigation(await readXml(entry.path), entry, labels);
  const seen = new Set<string>();
  const chapters: HostedImportChapter[] = [];
  const consume = hostedImportDocumentBudget();
  for (const [index, ref] of refs.entries()) {
    signal?.throwIfAborted();
    const entry = entries.get(ref.getAttribute('idref') ?? '');
    if (ref.localName !== 'itemref' || !entry?.path) throw new HostedImportError('invalid');
    if (entry.mediaType !== 'application/xhtml+xml') throw new HostedImportError('unsupported');
    if (seen.has(entry.path)) throw new HostedImportError('invalid');
    seen.add(entry.path);
    const html = await readXml(entry.path);
    const body = child(html, 'body');
    if (html.localName !== 'html' || html.namespaceURI !== xhtml || !body) throw new HostedImportError('invalid');
    const hints = noticesForHostedImport();
    const chapterLanguage = importLanguage(languageOf(body) ?? languageOf(html), hints) ?? language;
    const heading = descendants(body, 'h1')[0]?.textContent;
    const chapterTitle =
      labels.get(entry.path) ??
      importTitle(heading) ??
      importTitle(child(child(html, 'head') ?? html, 'title')?.textContent);
    const document = textSnapshotFromDom(chapterDom(body, chapterLanguage, hints, parser));
    consume(document);
    chapters.push({
      source: entry.path,
      title: chapterTitle ?? `Chapter ${index + 1}`,
      language: chapterLanguage,
      document,
      notices: hints.items,
    });
  }
  return { format: 'epub', title, language, chapters, notices: notices.items };
}
