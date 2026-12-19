import { importConversation, importPerplexityAnswer } from '@rezics/document/conversation-import';
import { attachMedia, mediaIndex, type ConversationImport, type Reference } from './media.ts';
import { activityCells, activityGroups, exchange, product, takeoutHtml, takeoutJson } from './takeout.ts';
import { MiB, utf8, zipEntries, type Entry } from './zip.ts';

const encoder = new TextEncoder();
const byNumber = new Intl.Collator('en', { numeric: true });
const conversationFile = /(?:^|\/)conversations?(?:[-_. ]?\d+)?\.(?:json|jsonl)$/i;
const grokFile = /(?:^|\/)prod-grok-backend\.json$/i;
const activityFile = /(?:^|\/)(?:My\s*Activity|我的活動|我的活动(?:记录)?)(?:[-_. ]?\d+)?\.(?:json|html?)$/i;

function selected(entries: Entry[]) {
  return entries
    .filter(
      (entry) =>
        conversationFile.test(entry.name) ||
        grokFile.test(entry.name) ||
        (activityFile.test(entry.name) && (!entry.name.includes('/') || product.test(entry.name.split('/').at(-2)!))),
    )
    .sort((a, b) => byNumber.compare(a.name, b.name));
}

// Split only at top-level delimiters. Keep a single record in memory while
// parsing and recover intact siblings of an invalid or oversized record.
function* members(source: string) {
  if (!source.endsWith(source[0] === '[' ? ']' : '}')) throw new TypeError('Truncated export.');
  let start = 1;
  let depth = 0;
  let string = false;
  for (let i = 1; i < source.length - 1; i++) {
    const c = source[i];
    if (string) {
      if (c === '\\') i++;
      else if (c === '"') string = false;
    } else if (c === '"') string = true;
    else if (c === '[' || c === '{') depth++;
    else if (c === ']' || c === '}') depth--;
    else if (c === ',' && depth === 0) {
      yield source.slice(start, i).trim();
      start = i + 1;
    }
    if (depth < 0) throw new TypeError('Invalid array.');
  }
  if (depth || string) throw new TypeError('Truncated record.');
  const last = source.slice(start, -1).trim();
  if (last || start > 1) yield last;
}

// Grok also exports projects, tasks and other account data. Only inspect
// the top-level conversations member and require the response schema there.
function grokList(source: string) {
  if (!source.startsWith('{') || !/"conversations"\s*:\s*\[/.test(source)) return;
  for (const field of members(source)) {
    if (/^"conversations"\s*:\s*\[/.test(field)) return field.slice(field.indexOf('['));
  }
  return;
}

function jsonLines(source: string) {
  const end = source.indexOf('\n');
  if (end < 0 || !source.startsWith('{')) return source;
  let header;
  try {
    header = JSON.parse(source.slice(0, end));
  } catch {
    return source;
  }
  if (header?.version !== 'rezics-conversation-v1' || 'messages' in header) return source;
  const lines = source.slice(end + 1).split('\n', 2001);
  if (lines.length > 2000) throw new RangeError('Too many JSONL messages.');
  return JSON.stringify({ ...header, messages: lines.map((line) => JSON.parse(line)) });
}

export interface ReadOptions {
  provider?: 'auto' | 'perplexity';
}

export async function readConversations(files: readonly File[], options: ReadOptions = {}) {
  const items: ConversationImport[] = [];
  const warnings: string[] = [];
  function warn(message: string) {
    if (warnings.length < 100) warnings.push(message);
    else if (warnings.length === 100) warnings.push('Further import warnings were omitted.');
  }

  const budget = { data: 128 * MiB, media: 32 * MiB, output: 64 * MiB, records: 10000, files: 512 };
  const exhausted = () => budget.records <= 0 || budget.files <= 0 || budget.output <= 0;
  if (files.length > 128) warn('Only the first 128 selected files were considered.');
  for (const [i, file] of files.slice(0, 128).entries()) {
    if (exhausted()) break;
    const fileNumber = 'File ' + (i + 1);
    const zip = /\.zip$/i.test(file.name) || file.type === 'application/zip';
    if (options.provider === 'perplexity' && (zip || !/\.(?:md|markdown|txt)$/i.test(file.name))) {
      warn(fileNumber + ' · Choose a Markdown answer or use automatic detection for other formats.');
      continue;
    }
    let entries: Entry[];
    try {
      entries = zip
        ? await zipEntries(file, (message) => warn(fileNumber + ' · ' + message))
        : [
            {
              name: file.name,
              size: file.size,
              compressed: file.size,
              read: async () => new Uint8Array(await file.arrayBuffer()),
            },
          ];
    } catch {
      warn(fileNumber + ' · Invalid, unsupported or oversized ZIP directory. Try the extracted conversation files.');
      continue;
    }
    const manifests = zip ? selected(entries) : entries;
    if (!manifests.length) warn(fileNumber + ' · No conversation or Gemini activity file found.');
    const media = mediaIndex(zip ? entries : []);

    async function add(item: ConversationImport, refs: Reference[], entry: Entry, native = false) {
      if (budget.output <= 0) return;
      budget.output -= encoder.encode(JSON.stringify(item.conversation)).length;
      if (budget.output < 0) return;
      if (refs.length || native) await attachMedia(item, refs, media, budget, entry.name, native);
      items.push(item);
    }

    for (const [j, entry] of manifests.entries()) {
      if (exhausted()) break;
      budget.files--;
      const context = zip ? fileNumber + ' · entry ' + (j + 1) : fileNumber;
      const cost = Math.max(entry.size, entry.compressed);
      if (cost > 32 * MiB || cost > budget.data) {
        warn(context + ' · Exceeds the 32 MiB file or 128 MiB combined data limit.');
        continue;
      }
      budget.data -= cost;
      let source: string;
      try {
        source = utf8.decode(await entry.read()).trim();
      } catch {
        warn(context + ' · Unable to read this entry. Check the encoding, encryption or ZIP integrity.');
        continue;
      }
      if (options.provider === 'perplexity') {
        budget.records--;
        try {
          await add(importPerplexityAnswer(source), [], entry);
        } catch {
          warn(context + ' · Empty, invalid or oversized Perplexity answer.');
        }
        continue;
      }
      const activities: NonNullable<ReturnType<typeof takeoutJson>>[] = [];
      let number = 0;
      let skipped = 0;
      try {
        if (/\.html?$/i.test(entry.name) || source.startsWith('<')) {
          for (const cell of activityCells(source)) {
            if (budget.records-- <= 0) break;
            number++;
            try {
              const activity = takeoutHtml(cell);
              if (activity) activities.push(activity);
              else skipped++;
            } catch {
              skipped++;
            }
          }
        } else {
          const list = /\.jsonl$/i.test(entry.name) ? undefined : grokList(source);
          const grok = list !== undefined || grokFile.test(entry.name);
          const data = list ?? source;
          const records = data.startsWith('[') ? members(data) : [data];
          for (let raw of records) {
            if (budget.records-- <= 0 || budget.output <= 0) break;
            number++;
            try {
              if (raw.length > 8 * MiB || encoder.encode(raw).length > 8 * MiB) throw new RangeError();
              let native = false;
              if (grok) {
                const value = JSON.parse(raw);
                if (!value?.conversation || !Array.isArray(value.responses))
                  throw new TypeError('Invalid Grok conversation.');
                raw = JSON.stringify({ conversation: value.conversation, responses: value.responses });
              } else if (raw.startsWith('{')) {
                raw = jsonLines(raw);
                let value;
                try {
                  value = JSON.parse(raw);
                } catch {
                  /* A Codex session contains multiple events. */
                }
                native = value?.version === 'rezics-conversation-v1' && source.startsWith('{');
                const activity = native ? undefined : takeoutJson(value);
                if (activity) {
                  activities.push(activity);
                  continue;
                }
                if (value && ('header' in value || 'products' in value) && !('mapping' in value)) {
                  skipped++;
                  continue;
                }
              }
              const refs: Reference[] = [];
              const item = importConversation(raw, (messageId, id) => refs.push({ messageId, id }));
              await add(item, refs, entry, native);
            } catch (error) {
              const reason =
                error instanceof RangeError
                  ? 'Size or complexity limit exceeded.'
                  : 'Unsupported or malformed conversation.';
              warn(context + ' · record ' + number + ' · ' + reason);
            }
          }
        }
      } catch {
        warn(context + ' · Invalid or oversized activity or conversation file.');
      }
      if (!number) warn(context + ' · No conversation records found.');
      if (skipped) warn(context + ' · Skipped ' + skipped + ' unsupported or unreadable activity records.');
      for (const group of activityGroups(activities)) {
        if (budget.output <= 0) break;
        try {
          const { item, refs } = exchange(group);
          await add(item, refs, entry);
        } catch {
          if (group.length > 1) warn(context + ' · Could not combine a chat. Importing its individual activities.');
          for (const activity of group) {
            try {
              const { item, refs } = exchange([activity]);
              await add(item, refs, entry);
            } catch {
              warn(context + ' · Skipped an invalid or oversized Gemini activity.');
            }
          }
        }
      }
    }
  }
  if (exhausted()) warn('Reached the file, record or retained data limit. Import smaller batches.');
  return { items, warnings };
}
