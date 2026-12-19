import { importConversation } from '@rezics/document/conversation-import';
import { parse, HTMLElement, type Node } from 'node-html-parser';
import type { Reference } from './media.ts';
import { fence } from './presentation.ts';

type Activity = {
  prompt: string;
  unconfirmed: boolean;
  answer: string;
  thread?: string | undefined;
  time?: string | undefined;
  uploads: string[];
  images: string[];
};

type Row = Record<string, unknown>;
function row(value: unknown) {
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Row;
  return undefined;
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.flatMap((item) => row(item) ?? []) : [];
}

export const product = /^(?:Gemini(?:\s*(?:Apps|(?:系列)?應用程式|应用))?|Bard)$/i;
const promptLabel = /^(?:Prompted\s+|Asked Gemini:\s*)/i;
function chatLink(urls: unknown[]) {
  const threads = new Set<string>();
  for (const url of urls) {
    if (typeof url !== 'string') continue;
    const id = /^https:\/\/gemini\.google\.com\/(?:u\/\d+\/)?app\/([a-zA-Z0-9_-]+)\/?(?:[?#]|$)/.exec(url)?.[1];
    if (id) threads.add(id);
  }
  return threads.size === 1 ? [...threads][0] : undefined;
}

// No live DOM, resource requests or provider scripts. Limit the tree before
// traversing it and discard non-visible subtrees before reading any text.
function inert(source: string) {
  let tags = 0;
  for (let i = 0; i < source.length; i++)
    if (source[i] === '<' && ++tags > 500000) throw new RangeError('Too many HTML tags.');
  const root = parse(source, {
    lowerCaseTagName: true,
    blockTextElements: { script: false, style: false, noscript: false },
  });
  function prune(node: Node, depth: number) {
    if (depth > 80) throw new RangeError('Too many nested HTML elements.');
    node.childNodes = node.childNodes.filter((child) => {
      if (!(child instanceof HTMLElement)) return true;
      if (
        /^(script|style|noscript|iframe|template|svg|object|button|form|head)$/.test(child.rawTagName) ||
        child.hasAttribute('hidden') ||
        child.getAttribute('aria-hidden') === 'true' ||
        /(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(child.getAttribute('style') ?? '')
      )
        return false;
      prune(child, depth + 1);
      return true;
    });
  }
  prune(root, 0);
  return root;
}

function localFile(value: unknown) {
  if (typeof value !== 'string' || !value || /[\\/:]/.test(value.replace(/^\.\//, ''))) return '';
  try {
    return decodeURIComponent(value.replace(/^\.\//, ''));
  } catch {
    return '';
  }
}

function toMarkdown(node: Node, files: string[]): string {
  if (!(node instanceof HTMLElement)) return node.text;
  const tag = node.rawTagName;
  if (tag === 'img') {
    const id = localFile(node.getAttribute('src'));
    if (id) files.push(id);
    return '[Image]';
  }
  if (tag === 'pre' || tag === 'code') {
    const code = node.text;
    const delimiter = fence(code, tag === 'pre' ? 3 : 1);
    if (tag === 'code') return delimiter + ' ' + code + ' ' + delimiter;
    const language = node.querySelector('code')?.classNames.match(/\blanguage-([\w+#-]+)/)?.[1] ?? '';
    return '\n\n' + delimiter + language + '\n' + code + '\n' + delimiter + '\n\n';
  }
  if (tag === 'table') {
    const lines = node
      .querySelectorAll('tr')
      .filter((tr) => tr.closest('table') === node)
      .map((tr) =>
        tr.childNodes
          .filter((cell) => /^(td|th)$/.test(cell.rawTagName))
          .map((cell) => toMarkdown(cell, files).trim().replace(/\n+/g, ' ').replaceAll('|', '\\|')),
      );
    if (!lines.length) return '';
    const columns = lines[0]!.length;
    if (!columns || lines.some((line) => line.length !== columns))
      return '\n\n' + lines.map((line) => line.join(' · ')).join('\n\n') + '\n\n';
    lines.splice(1, 0, Array<string>(columns).fill('---'));
    return '\n\n' + lines.map((line) => '| ' + line.join(' | ') + ' |').join('\n') + '\n\n';
  }
  const value = node.childNodes.map((child) => toMarkdown(child, files)).join('');
  if (tag === 'br') return '\n';
  if (tag === 'a') {
    const href = node.getAttribute('href');
    const link = href && /^https?:\/\//i.test(href) && URL.parse(href);
    if (link && !link.username && !link.password) return '[' + value + '](<' + link.href + '>)';
    return value;
  }
  if (/^h[1-6]$/.test(tag)) return '\n\n' + '#'.repeat(Number(tag[1])) + ' ' + value + '\n\n';
  if (tag === 'strong' || tag === 'b') return '**' + value + '**';
  if (tag === 'em' || tag === 'i') return '*' + value + '*';
  if (tag === 'li') return (node.parentNode.rawTagName === 'ol' ? '1. ' : '- ') + value.trim() + '\n';
  if (tag === 'blockquote') return '\n\n> ' + value.trim().replaceAll('\n', '\n> ') + '\n\n';
  if (['ul', 'ol', 'div', 'p', 'section'].includes(tag)) return '\n\n' + value + '\n\n';
  return value;
}

function iso(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const text = value.replace(/\s+/gu, ' ').trim();
  if (!/(?:Z|UTC|GMT|[+-]\d\d:?\d\d)$/.test(text)) return undefined;
  const instant = Date.parse(text);
  if (Number.isFinite(instant)) return new Date(instant).toISOString();
  return undefined;
}

export function takeoutJson(value: unknown): Activity | undefined {
  const item = row(value);
  if (!item || typeof item.title !== 'string') return;
  const products = Array.isArray(item.products) ? item.products : [];
  if (![item.header, ...products].some((label) => typeof label === 'string' && product.test(label))) return;
  const title = item.title.trim();
  const subtitles = rows(item.subtitles);
  const alt = subtitles[0]?.value;
  const subtitle = /^(Asked Gemini:|Talked to Bard)/i.test(title) && typeof alt === 'string';
  const unconfirmed = !subtitle && !promptLabel.test(title);
  const prompt = (subtitle ? alt : title.replace(promptLabel, '')).trim();
  if (unconfirmed && (!item.safeHtmlItem || /^(Created|Used|Cleared)\b/i.test(title))) return;
  if (!prompt) return;
  const images: string[] = [];
  const html =
    typeof item.safeHtmlItem === 'string'
      ? [item.safeHtmlItem]
      : rows(item.safeHtmlItem)
          .map((part) => part.html)
          .filter((part): part is string => typeof part === 'string');
  if (!html.length && typeof item.description === 'string') html.push(item.description);
  const answer = html
    .map((fragment) => toMarkdown(inert(fragment), images))
    .join('\n\n')
    .trim();
  if (unconfirmed && !answer) return;
  const uploads = rows(item.attachmentInfo)
    .map((file) => localFile(file.fileName ?? file.name))
    .filter(Boolean);
  const thread = chatLink([item.titleUrl, ...rows(item.details).map((detail) => detail.url)]);
  return { prompt, unconfirmed, answer, thread, time: iso(item.time), uploads, images };
}

export function activityCells(source: string) {
  return inert(source).querySelectorAll('.outer-cell');
}

export function takeoutHtml(cell: HTMLElement): Activity | undefined {
  const header = cell.querySelector('.header-cell');
  const body = cell.querySelector('.content-cell');
  if (!header || !body || !product.test((header.querySelector('p, h3') ?? header).text.trim())) return;
  const uploads: string[] = [];
  const images: string[] = [];
  // The body holds the prompt, a timestamp on its own line, then the reply.
  // Other cells hold location, products and account activity details.
  const lines: Node[][] = [[]];
  for (const child of body.childNodes) {
    if (child.rawTagName === 'br') lines.push([]);
    else lines.at(-1)!.push(child);
  }
  const text = (line: Node[]) =>
    line
      .map((node) => node.text)
      .join('')
      .trim();
  const boundary = lines.findIndex((line, index) => {
    if (!index) return false;
    const value = text(line);
    return value.length <= 100 && (iso(value) || (/\b\d{4}\b/.test(value) && /\d{1,2}:\d\d/.test(value)));
  });
  if (boundary < 1) return;
  const label = lines.slice(0, boundary).map(text).join('\n').trim();
  if (/^(Created|Used|Cleared)\b/i.test(label)) return;
  const unconfirmed = !promptLabel.test(label);
  const prompt = label.replace(promptLabel, '').trim();
  if (!prompt) return;
  for (const node of lines.slice(0, boundary).flat()) {
    if (node instanceof HTMLElement && ['a', 'img'].includes(node.rawTagName)) {
      const file = localFile(node.getAttribute('src') ?? node.getAttribute('href'));
      if (file) uploads.push(file);
    }
  }
  const answer = lines
    .slice(boundary + 1)
    .map((line) => line.map((node) => toMarkdown(node, images)).join(''))
    .join('\n')
    .trim();
  if (unconfirmed && !answer) return;
  const thread = chatLink(
    cell
      .querySelectorAll('.content-cell')
      .filter((el) => el !== body)
      .flatMap((el) => el.querySelectorAll('a').map((link) => link.getAttribute('href'))),
  );
  return { prompt, unconfirmed, answer, time: iso(text(lines[boundary]!)), thread, uploads, images };
}

export function activityGroups(activities: Activity[]) {
  const groups = new Map<string, Activity[]>();
  for (const [index, activity] of activities.entries()) {
    const key = !activity.unconfirmed && activity.thread && activity.time ? activity.thread : '.' + index;
    const group = groups.get(key) ?? [];
    group.push(activity);
    groups.set(key, group);
  }
  return groups.values();
}

export function exchange(group: Activity[]) {
  if (group.length > 1000) throw new RangeError('Too many exchanges.');
  group.sort((a, b) => (a.time ?? '').localeCompare(b.time ?? ''));
  const refs: Reference[] = [];
  const title = [...group[0]!.prompt.slice(0, 192)].slice(0, 96).join('').replace(/\s+/gu, ' ');
  const contents = [];
  for (const { prompt, answer, time, uploads, images } of group) {
    contents.push({ role: 'user', parts: [{ text: prompt }], time });
    for (const id of uploads) refs.push({ messageId: 'm' + contents.length, id });
    if (answer) {
      contents.push({ role: 'model', parts: [{ text: answer }] });
      for (const id of images) refs.push({ messageId: 'm' + contents.length, id });
    }
  }
  const item = importConversation(JSON.stringify({ title, contents }));
  if (group[0]!.unconfirmed) {
    // A localized activity title may include Google's event label. Preserve it
    // for review without attributing its exact wording to a person.
    const speaker = item.conversation.participants[0]!;
    speaker.kind = 'unknown';
    speaker.displayName = 'Activity';
    item.warnings.push(
      'Check this unfamiliar activity label. The original title was kept without assigning a speaker.',
    );
  } else if (!group[0]!.thread) item.warnings.push('No chat link was provided. This activity is shown separately.');
  if (group.some((activity) => !activity.answer)) item.warnings.push('A prompt has no recorded text response.');
  if (group.some((activity) => !activity.time)) item.warnings.push('An activity time was missing or ambiguous.');
  return { item, refs };
}
