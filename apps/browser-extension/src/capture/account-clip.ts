import type { Companion } from '@rezics/account-sync/companion';
import { captureSource, type CaptureMode } from '@rezics/web-clipper';
import {
  excerpt,
  highlightError,
  highlightLimit,
  location,
  readingParts,
  savedText,
  type Highlight,
} from './highlights';
import { placeLabel, progress, validPlace, type ReadingPlace } from './position';
import type { SavedClip } from './saved';

const format = 'connect-clip/1';
const bytes = 1024 * 1024;
const encoder = new TextEncoder();
const maxCopies = 256;
const idPattern = /^clip_[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const invalid = 'This account clip is incomplete. Reopen the saved copy.';
const privateText = 'Check for links, handles, sign-in details or conversations. Remove them or save on this device.';
const large = 'This clip exceeds the 1 MiB account limit. Keep it on this device or select a shorter passage.';

// Account clips are a separate text edition. Never serialize or spread a captured record,
// a browser handle, a prompt, or an imported conversation into the account store.
export type AccountClip = {
  format: typeof format;
  mode: CaptureMode;
  title: string;
  captured: string;
  text: string;
  tags: string;
  note: string;
  highlights: Highlight[];
  reading?: ReadingPlace;
};
export type AccountCopy = { owner: string; id: string; raw: string; clip: AccountClip };

function words(value: string, max: number) {
  if (typeof value !== 'string' || value.length > max || !value.isWellFormed() || value.includes('\0'))
    throw Error(invalid);
  // Recheck every user-visible field on edit, inbound reads and transfers. Address
  // metadata and generated Markdown destinations are excluded separately.
  const source = value.normalize('NFKC').replace(/\\([_.\-:@])/g, '$1');
  if (
    /@|:\/\/|(?:^|[\s(])(?:www\.|\/\/|(?:file|mailto|data|javascript|blob|chrome|https?):|(?:\/home|\/Users|[a-z]:\\)\b)|\b(?:localhost|[a-z\d-]{1,63}\.(?:com|org|net|edu|gov|io|ai|app|dev|local|test|example|invalid))\b/i.test(
      source,
    ) ||
    /\b[a-z\d-]{1,63}\.[a-z]{2,63}[/#?]|\b\d{1,3}(?:\.\d{1,3}){3}\b|%(?:2f|3a|40)|[?&#][^\s=]{1,100}=/i.test(source) ||
    /(?:^|\n)[\t #>*-]{0,80}(?:user|assistant|system|human|chatgpt|claude|gemini)\s*:|(?:api[ _-]?key|token|session|password|passphrase|authorization|cookie|signature|secret|credential)["']?\s*[:=]|\bbearer\s+\S|-----BEGIN [^\n]{0,96}PRIVATE KEY|\b(?:sk-|gh[pousr]_|github_pat_|AKIA|eyJ)[\w-]{12,}/i.test(
      source,
    )
  )
    throw Error(privateText);
  return value;
}

function timestamp(value: string) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) ||
    new Date(value).toISOString() !== (value.length === 20 ? value.slice(0, -1) + '.000Z' : value)
  )
    throw Error(invalid);
  return value;
}

export function encodeClip(clip: AccountClip) {
  if (clip.format !== format || !['article', 'template', 'selection'].includes(clip.mode)) throw Error(invalid);
  const title = words(clip.title, 512);
  const text = words(clip.text, clip.mode === 'selection' ? 32_768 : 1_000_000);
  if (!title.trim() || !text.trim()) throw Error(invalid);
  if (!Array.isArray(clip.highlights) || clip.highlights.length > highlightLimit) throw Error(invalid);
  const highlights = clip.highlights.map(({ start, end, note }) => ({ start, end, note: words(note, 512) }));
  if (highlightError(text, highlights)) throw Error(invalid);
  const parts = readingParts(text);
  for (const { start, end } of highlights) {
    const { offset, part } = location(parts, start);
    if (end > offset + parts[part]!.length) throw Error(invalid);
  }
  let reading: ReadingPlace | undefined;
  if (clip.reading !== undefined) {
    if (!text || !validPlace(clip.reading, text, parts)) throw Error(invalid);
    const { added, part, start, finished } = clip.reading;
    reading = { added: timestamp(added), part, start, finished };
  }
  const raw = JSON.stringify({
    format,
    mode: clip.mode,
    title,
    captured: timestamp(clip.captured),
    text,
    tags: words(clip.tags, 256),
    note: words(clip.note, 32_768),
    highlights,
    reading,
  });
  if (raw.length > bytes || encoder.encode(raw).length > bytes) throw Error(large);
  return raw;
}

export function decodeClip(id: string, raw: string): AccountClip {
  if (!idPattern.test(id) || raw.length > bytes) throw Error(invalid);
  const value: AccountClip = JSON.parse(raw);
  if (encodeClip(value) !== raw) throw Error(invalid);
  return value;
}

export function validAccountClip(id: string, value: string) {
  try {
    decodeClip(id, value);
    return true;
  } catch {
    return false;
  }
}

// Locate the first differing character instead of clipping both sides at the same prefix.
function changedText(label: string, text: string, expanded: boolean, prior = '') {
  if (text === prior) return;
  if (expanded && text.length > 112) return label + ' · ' + text;
  let offset = 0;
  while (offset < text.length && text[offset] === prior[offset]) offset++;
  if (offset && /[\uD800-\uDBFF]/u.test(text[offset - 1]!)) offset--;
  const start = Math.max(0, offset - 32);
  const end = Math.min(text.length, offset + 80);
  const snippet = (start ? '…' : '') + text.slice(start, end) + (end < text.length ? '…' : ' [end]');
  return label + ' · ' + (offset + 1) + ' · ' + snippet;
}

export function describeAccountClip(id: string, value: string, other?: string | null, expanded = false) {
  // Conflict review can precede admission into this installation's shelf.
  let clip: AccountClip;
  try {
    clip = decodeClip(id, value);
  } catch {
    return 'This version cannot be opened in Connect.';
  }
  const before = other && validAccountClip(id, other) ? decodeClip(id, other) : undefined;
  const parts = readingParts(clip.text);
  const index = clip.highlights.findIndex((m, i) => JSON.stringify(m) !== JSON.stringify(before?.highlights[i]));
  const mark = clip.highlights[index];
  return [
    clip.title,
    new Date(clip.captured).toLocaleString(),
    clip.highlights.length + ' highlights',
    changedText('Annotation', clip.note, expanded, before?.note),
    changedText('Tags', clip.tags, expanded, before?.tags),
    mark && location(parts, mark.start).label,
    mark && excerpt(clip.text, mark).slice(0, 80),
    mark && changedText('Highlight note', mark.note, expanded, before?.highlights[index]?.note),
    clip.reading && progress(clip.reading) + ' · ' + placeLabel(clip.reading, parts),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function checkAccountSource(item: SavedClip) {
  const url = captureSource(item.url);
  if (
    /^(?:localhost|127\.|0\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|\[|.*\.(?:local|internal)$)/i.test(
      url.hostname,
    ) ||
    /(?:^|\.)(?:perplexity\.ai|grok\.com|deepseek\.com|copilot\.microsoft\.com)$/.test(url.hostname) ||
    /\/(?:conversations?|chats?|messages?|history|inbox|account|settings)(?:\/|$)/i.test(
      decodeURIComponent(url.pathname),
    )
  )
    throw Error(privateText);
}

export function prepareAccountClip(item: SavedClip, notes: boolean): AccountClip {
  checkAccountSource(item);
  const original = savedText(item);
  // Keep visible link labels. Reflowing existing ranges would attach notes to different words.
  const text = item.quote ? original : original.replace(/\]\(<https?:\/\/[^<>\s]*>\)/gi, ']');
  if (text !== original && (item.highlights?.length || item.reading?.part || item.reading?.start !== undefined))
    throw Error(
      'Links affect the saved positions. Transfer selected highlights instead, or keep this copy on the device.',
    );
  const clip: AccountClip = {
    format,
    mode: item.mode,
    title: item.title,
    captured: item.captured,
    text,
    note: notes ? item.note : '',
    tags: notes ? item.tags : '',
    highlights: (item.highlights ?? []).map(({ start, end, note }) => ({ start, end, note: notes ? note : '' })),
    reading: item.reading,
  };
  encodeClip(clip);
  return clip;
}

// An account reading is deliberately addressless. Only the reader and text controls consume this view.
export function readingCopy({ clip, id }: AccountCopy): SavedClip {
  return {
    id,
    mode: clip.mode,
    title: clip.title,
    originalTitle: clip.title,
    captured: clip.captured,
    markdown: clip.text,
    quote: null,
    reading: clip.reading,
    highlights: clip.highlights,
    note: clip.note,
    tags: clip.tags,
    revision: 1,
    url: '',
    site: 'Account copy',
    author: '',
    published: '',
    subjectId: '',
    identifiers: [],
  };
}

export async function writeAccountClip(
  account: Companion,
  clip: AccountClip,
  previous?: AccountCopy,
): Promise<AccountCopy> {
  if (!account.owner || !account.ready || (previous && previous.owner !== account.owner))
    throw Error('Reopen your account before saving.');
  const id = previous?.id ?? 'clip_' + crypto.randomUUID();
  const raw = encodeClip(clip);
  if (!previous && account.items.size >= maxCopies)
    throw Error('The account holds up to 256 clips. Remove a copy first.');
  let total = encoder.encode(raw).length;
  for (const [key, value] of account.items) if (key !== id) total += encoder.encode(value).length;
  if (total > 4 * bytes) throw Error('Account clips exceed 4 MiB. Remove a copy or save on this device.');
  if (!(await account.save(id, previous?.raw ?? null, raw)))
    throw Error('Could not save. Keep your edits and check for a newer copy or available storage.');
  return { owner: account.owner, id, raw, clip };
}
