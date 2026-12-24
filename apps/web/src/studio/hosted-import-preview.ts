import { documentText, normalizeDocument, type DocumentNode } from '@rezics/document';
import { admitWriting, PortableWritingError } from '../threads/portable-writing';
import { HostedImportError, hostedImportLimits, readUtf8 } from './hosted-import-archive';
import { previewHostedEpub } from './hosted-import-epub';
import {
  hostedImportDocumentBudget,
  importHref,
  importLanguage,
  importTitle,
  noticesForHostedImport,
  type HostedImportChapter,
  type HostedImportPreview,
} from './hosted-import-format';

export { HostedImportError, hostedImportLimits } from './hosted-import-archive';
export type { HostedImportChapter, HostedImportNotice, HostedImportPreview } from './hosted-import-format';

/** Recognize a bounded simple front matter header and leave ordinary thematic breaks as chapter text. */
function markdownHeader(source: string): { text: string; title?: string; language?: string } {
  const prefix = source.slice(0, 4096);
  const header = /^---[ \t]*\r?\n([\s\S]+?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(prefix);
  if (!header) return { text: source };
  let title: string | undefined;
  let language: string | undefined;
  for (const line of header[1]!.split(/\r?\n/u)) {
    if (!line.trim() || line.startsWith('#')) continue;
    const field = /^([A-Za-z][A-Za-z0-9_-]*):[ \t]*(.*?)\s*$/u.exec(line);
    if (!field) return { text: source };
    const value = field[2]!.replace(/^(?:"(.*)"|'(.*)')$/u, (_match, double, single) => double ?? single);
    if (field[1] === 'title') title = value;
    if (field[1] === 'lang' || field[1] === 'language') language = value;
  }
  return title === undefined && language === undefined
    ? { text: source }
    : {
        text: source.slice(header[0].length),
        ...(title === undefined ? {} : { title }),
        ...(language === undefined ? {} : { language }),
      };
}

function markdownChapter(name: string, source: string): HostedImportChapter {
  const notices = noticesForHostedImport();
  const { text, title, language } = markdownHeader(source);
  let admitted: ReturnType<typeof admitWriting>;
  try {
    admitted = admitWriting(text, 'markdown');
  } catch (error) {
    if (error instanceof PortableWritingError && ['size', 'expanded', 'depth'].includes(error.code))
      throw new HostedImportError('limit');
    throw error;
  }
  if (admitted.nodes > hostedImportLimits.documentNodes) throw new HostedImportError('limit');
  if (admitted.repairs.attachments) notices.add('media', String(admitted.repairs.attachments));
  let omittedLinks = admitted.repairs.links;
  const rewriteLinks = (node: DocumentNode): DocumentNode => {
    const marks = node.marks?.filter((mark) => {
      if (mark.type !== 'link' || importHref(mark.attrs?.href)) return true;
      omittedLinks++;
      return false;
    });
    return {
      ...node,
      ...(node.content ? { content: node.content.map(rewriteLinks) } : {}),
      ...(marks ? { marks } : {}),
    };
  };
  const document = normalizeDocument({ ...admitted.body, profile: 'text', doc: rewriteLinks(admitted.body.doc) });
  if (omittedLinks) notices.add('link', String(omittedLinks));
  const heading = document.doc.content?.find((block) => block.type === 'heading');
  // A chapter title also appears in Contents, outside the document's disclosure controls.
  const headingTitle =
    heading && !heading.content?.some((inline) => inline.marks?.some((mark) => mark.type === 'spoiler'))
      ? documentText({ ...document, doc: { type: 'doc', content: [heading] } })
      : null;
  return {
    source: name,
    title:
      importTitle(title) ??
      importTitle(headingTitle) ??
      importTitle(name.replace(/\.(md|markdown)$/iu, '')) ??
      'Chapter',
    language: importLanguage(language, notices),
    document,
    notices: notices.items,
  };
}

/** Read only local files. The result is a mapping proposal with no native write or network effect. */
export async function previewHostedImport(files: readonly File[], signal?: AbortSignal): Promise<HostedImportPreview> {
  try {
    signal?.throwIfAborted();
    if (files.length > hostedImportLimits.chapters) throw new HostedImportError('limit');
    if (files.length === 1 && /\.epub$/iu.test(files[0]!.name)) {
      if (files[0]!.size > hostedImportLimits.archiveBytes) throw new HostedImportError('limit');
      const bytes = await files[0]!.arrayBuffer();
      signal?.throwIfAborted();
      return await previewHostedEpub(bytes, signal);
    }
    if (!files.length || files.some(({ name }) => !/\.(md|markdown)$/iu.test(name)))
      throw new HostedImportError('unsupported');
    if (
      files.some(({ size }) => size > hostedImportLimits.sourceBytes) ||
      files.reduce((sum, file) => sum + file.size, 0) > hostedImportLimits.expandedBytes
    )
      throw new HostedImportError('limit');
    const chapters: HostedImportChapter[] = [];
    const consume = hostedImportDocumentBudget();
    for (const file of files) {
      const bytes = new Uint8Array(await file.arrayBuffer());
      signal?.throwIfAborted();
      const chapter = markdownChapter(file.name, readUtf8(bytes));
      consume(chapter.document);
      chapters.push(chapter);
    }
    const sharedLanguage = chapters[0]!.language;
    return {
      format: 'markdown',
      title: null,
      language: chapters.every((chapter) => chapter.language === sharedLanguage) ? sharedLanguage : null,
      chapters,
      notices: [],
    };
  } catch (error) {
    signal?.throwIfAborted();
    throw error instanceof HostedImportError ? error : new HostedImportError('invalid');
  }
}
