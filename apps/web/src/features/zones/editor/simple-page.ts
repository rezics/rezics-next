import { UI_LOCALES, type CompositionDocument, type ZoneLanguage, type ZonePage } from '@rezics/composition';
import type { ZoneConfigureInput } from '../../../zones/appearance';

type PageText = Partial<Record<ZoneLanguage, string>>;

function supportedText(text: unknown): text is PageText {
  return (
    !!text &&
    typeof text === 'object' &&
    !Array.isArray(text) &&
    Object.entries(text).every(
      ([lang, value]) => UI_LOCALES.some((locale) => locale === lang) && typeof value === 'string',
    )
  );
}

/** Preserve an optional native timeline and local continuation when editing the page's introduction. */
export function simplePageFields({ content }: CompositionDocument) {
  let index = 0;
  const heading = content[0]?.type === 'Heading' && content[0].props.level === 1 ? content[index++] : undefined;
  const body = content[index]?.type === 'Text' ? content[index++] : undefined;
  const timeline = content[index]?.type === 'EventTimeline' ? content[index++] : undefined;
  const next = content[index];
  if (
    next &&
    (next.type !== 'Section' ||
      typeof next.props.moreRoute !== 'string' ||
      !next.props.moreRoute ||
      !Array.isArray(next.props.children) ||
      next.props.children.length ||
      content.length !== index + 1)
  )
    return null;
  const text = [heading, body].flatMap((block) => (block ? [block.props.text] : []));
  const plain = text.some((value) => typeof value === 'string');
  if (plain ? !text.every((value) => typeof value === 'string') : !text.every(supportedText)) return null;
  const translations = text.filter(supportedText);
  const languages = UI_LOCALES.filter((language) => translations.some((item) => !!item[language]));
  return { heading, body, timeline, next, plain, languages };
}

/** A local continuation is ordinary saved content. Renames use pageLinksForSave just like the block editor. */
export function guideTarget(pages: ZonePage[]) {
  const home = pages.find((page) => page.route === '');
  const route = home && simplePageFields(home.document)?.next?.props.moreRoute;
  if (typeof route !== 'string' || !route) return undefined;
  return pages.find((page) => page !== home && (page.route === route || page.aliases?.includes(route)));
}

export function isSimpleSite({ configuration, mounts }: ZoneConfigureInput) {
  const { pages, scope } = configuration;
  if (mounts.length || scope.length || !pages.length) return false;
  const target = guideTarget(pages);
  return pages.every(({ document, route }) => {
    const fields = simplePageFields(document);
    if (!fields || fields.timeline) return false;
    if (fields.next && (route !== '' || !target)) return false;
    return !!target || fields.plain || !document.content.length;
  });
}

export function editPageText(
  document: CompositionDocument,
  type: 'Heading' | 'Text',
  value: string,
  language?: ZoneLanguage,
): CompositionDocument {
  const fields = simplePageFields(document);
  if (!fields) return document;
  const { heading, body, timeline, next } = fields;
  if (fields.plain && language) return document;
  if (!fields.plain && !language && (heading || body)) return document;
  const old = type === 'Heading' ? heading : body;
  const previous = old?.props.text;
  let text: string | PageText = value;
  if (language) {
    text = supportedText(previous) ? { ...previous } : {};
    if (value) text[language] = value;
    else delete text[language];
  }
  const keep = typeof text === 'string' ? !!text : Object.keys(text).length > 0;
  const node = !keep
    ? undefined
    : old
      ? { ...old, props: { ...old.props, text } }
      : { type, props: { id: crypto.randomUUID(), text, ...(type === 'Heading' ? { level: 1 } : {}) } };
  const blocks = type === 'Heading' ? [node, body, timeline, next] : [heading, node, timeline, next];
  return { ...document, content: blocks.filter((item) => item !== undefined) };
}
