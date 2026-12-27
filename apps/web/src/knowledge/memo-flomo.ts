import { HostedImportError, hostedImportLimits as limits, readUtf8 } from '../studio/hosted-import-archive';

export const flomoLimit = 2048;

function invalid(): never {
  throw new HostedImportError('invalid');
}
function tooLarge(): never {
  throw new HostedImportError('limit');
}

/** Parse only in template contents. Never attach, clone, serialize or resolve a URL from this tree. */
export async function flomoEntries(file: File, signal: AbortSignal) {
  if (file.size > 4 * limits.sourceBytes) tooLarge();
  const buffer = await file.arrayBuffer();
  signal.throwIfAborted();
  const html = readUtf8(new Uint8Array(buffer));
  if (html.includes('\0')) invalid();
  // Bound markup before allocating nodes, including inputs with no recognizable records.
  let markup = 0;
  for (const char of html) if ((char === '<' || char === '=') && ++markup > 80000) tooLarge();
  const template = document.createElement('template');
  template.innerHTML = html;
  const entries: Element[] = [];
  let recognized = false;
  let nodes = 0;
  function inspect(parent: Node, depth: number, inside: boolean) {
    if (depth > limits.documentDepth) tooLarge();
    for (const node of parent.childNodes) {
      if (++nodes > 100000) tooLarge();
      if (!(node instanceof HTMLElement)) continue;
      const memo = node.matches('div.memo');
      if (memo) {
        if (inside) invalid();
        if (entries.length === flomoLimit) tooLarge();
        entries.push(node);
        recognized ||= !!node.querySelector(':scope > div.time') && !!node.querySelector(':scope > div.content');
      }
      inspect(node, depth + 1, inside || memo);
    }
  }
  inspect(template.content, 0, false);
  if (!recognized) invalid();
  return entries;
}

// A calendar reading alone cannot supply an instant, even when it is valid on this device.
function clock(value: string) {
  const match = /^(\d{4})-(\d\d)-(\d\d) ([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.exec(value);
  if (!match) return;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year && day && day <= (days[month] ?? 0)) return value;
}

const media = '.files, .audio-player, img, audio, video, source, picture, object, embed, iframe';
const withdrawn =
  '[hidden], [aria-hidden="true"], .withdrawn, .deleted, [data-deleted="true"], [data-state="withdrawn"], [data-state="deleted"]';

function writing(content: Element) {
  const parts: string[] = [];
  let boundary = false;
  function append(value: string) {
    if (boundary && !value.trim()) return;
    if (boundary && parts.length && parts.at(-1) !== '\n') parts.push('\n');
    parts.push(value);
    boundary = false;
  }
  function visit(parent: Element) {
    for (const node of parent.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        append(node.textContent ?? '');
        continue;
      }
      if (!(node instanceof HTMLElement) || node.matches(media)) continue;
      if (node.matches('br')) append('\n');
      else if (node.matches('p, li, ol, ul, div, blockquote, pre')) {
        boundary = true;
        visit(node);
        boundary = true;
      } else if (node.matches('a, b, strong, i, em, u, s, del, span, mark, code, small, sub, sup')) visit(node);
      else if (!node.matches('script, style, template, noscript, link, meta')) invalid();
    }
  }
  visit(content);
  const lines = parts.join('').split('\n', 10001);
  if (lines.length > 10000) tooLarge();
  return lines
    .map((line) => line.trim())
    .join('\n')
    .trim();
}

function hashtags(text: string) {
  const tags: string[] = [];
  let count = 0;
  for (const match of text.matchAll(/(?:^|\s)#([^\s]+)/gu)) {
    const tag = match[1]!;
    // Keep punctuation and fragments in the writing. Never guess a shorter path or invent parent tags.
    if (/^[\p{L}\p{N}\p{M}_-]+(?:\/[\p{L}\p{N}\p{M}_-]+)*$/u.test(tag)) {
      count++;
      if (tags.length < 128) tags.push(tag);
    }
  }
  return { tags, count };
}

export function flomoEntry(entry: Element) {
  const times = entry.querySelectorAll(':scope > div.time');
  const contents = entry.querySelectorAll(':scope > div.content');
  const content = contents[0];
  if (
    !content ||
    contents.length !== 1 ||
    times.length > 1 ||
    entry.matches('.time, .content') ||
    content.matches('.time')
  )
    invalid();
  if (entry.closest(withdrawn) || content.querySelector(withdrawn) || content.matches(withdrawn)) return null;
  const time = clock(times[0]?.textContent?.trim() ?? '');
  const text = writing(content);
  const attachment =
    !!entry.querySelector('img, audio, video, source, picture, object, embed, iframe, .audio-player, .files > *') ||
    !!entry.querySelector('.files')?.textContent?.trim();
  return { time, text, ...hashtags(text), attachment };
}
