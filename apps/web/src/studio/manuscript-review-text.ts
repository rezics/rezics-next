import { hostedImportLimits, readUtf8 } from './hosted-import-archive';
import { returnCopy } from './manuscript-return-copy';

export const unsafeLine = /[\p{Cc}\p{Cs}\u2028\u2029\u202a-\u202e\u2066-\u2069]/u;
export const reserved = /[⟦⟧]/u;
export const omitted = '⟦—⟧';
export const altPrefix = '⟦ALT⟧ ';
export const marker = (index: number) => ('[' + (index + 1) + ']') as `[${number}]`;
export const instructions = (copy: typeof returnCopy.en) => copy.guide + ' ' + copy.protected;

export function numberedLines(bytes: Uint8Array<ArrayBuffer>, count: number) {
  if (bytes.byteLength > hostedImportLimits.sourceBytes) throw new Error('Review copy exceeds 1 MiB');
  const split = readUtf8(bytes)
    .replaceAll('\r\n', '\n')
    .split('\n', count * 2 + 1);
  if (split.length > count * 2) throw new Error('Too many lines in review copy');
  return split.filter(Boolean);
}

// Retained TXT files contain no block IDs. Their text can locate a candidate, never authorize a patch.
export function retainedCopy(bytes: Uint8Array<ArrayBuffer>) {
  const lines = numberedLines(bytes, hostedImportLimits.documentNodes + 3);
  const header = lines[0];
  const title = lines[1];
  if (!header || !/^REZICS Chapter [12] · [a-f0-9]{64}$/.test(header) || !title || unsafeLine.test(title))
    throw new Error('Invalid chapter header or title');
  const mixed = header.startsWith('REZICS Chapter 2');
  const guide = mixed ? lines[2] : undefined;
  if (mixed && !Object.values(returnCopy).some((copy) => instructions(copy) === guide))
    throw new Error('Invalid review instructions');
  const paragraphs = lines.slice(mixed ? 3 : 2);
  if (!paragraphs.length || paragraphs.length > hostedImportLimits.documentNodes)
    throw new Error('Invalid chapter length');
  const locations = new Map<string, number>();
  for (const [index, line] of paragraphs.entries()) {
    const prefix = marker(index);
    if (unsafeLine.test(line) || (line !== prefix && !line.startsWith(prefix + ' ')))
      throw new Error('Invalid paragraph at ' + prefix);
    const text = line.slice(prefix.length + 1);
    paragraphs[index] = text;
    locations.set(text, locations.has(text) ? 0 : index + 1);
  }
  return { header, title, mixed, guide, paragraphs, locations };
}

type Copy = ReturnType<typeof retainedCopy>;

export function compareRetainedCopies(sent: Copy, returned: Copy, current: Copy) {
  if (
    sent.header !== returned.header ||
    sent.title !== returned.title ||
    sent.guide !== returned.guide ||
    sent.paragraphs.length !== returned.paragraphs.length
  )
    throw new Error('Return does not match the retained handout');
  const same = current.header === sent.header;
  if (
    same &&
    (sent.title !== current.title ||
      sent.paragraphs.length !== current.paragraphs.length ||
      sent.paragraphs.some((text, i) => current.paragraphs[i] !== text))
  )
    throw new Error('Handouts disagree under one header');

  const changes = [];
  for (const [index, before] of sent.paragraphs.entries()) {
    const after = returned.paragraphs[index]!;
    if (before === after) continue;
    if (!after.trim() || (sent.mixed && before === omitted)) throw new Error('Invalid change at ' + marker(index));
    const protectedLine = sent.mixed && (reserved.test(before) || reserved.test(after));
    const candidate = current.locations.get(before);
    const match = protectedLine
      ? 'check protected line in Studio'
      : same
        ? 'same copy'
        : !before.trim() || current.title !== sent.title
          ? 'check chapter'
          : !sent.locations.get(before) || candidate === 0
            ? 'repeated wording'
            : !candidate || (current.mixed && reserved.test(before))
              ? 'changed or missing'
              : 'unique wording';
    const line = match === 'same copy' ? index + 1 : match === 'unique wording' ? candidate : undefined;
    changes.push({ original: index + 1, before, after, match, line, previous: sent.paragraphs[index - 1] });
  }
  return { same, changes };
}
