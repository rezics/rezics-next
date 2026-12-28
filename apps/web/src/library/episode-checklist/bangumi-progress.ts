import { parseCatalogueJson } from '@rezics/definitions/catalogue';
import * as v from 'valibot';
import { CANONICAL_ID, type ChecklistViewerBinding } from './contract';
import type { BangumiFile } from './episode-file';

export const bangumiProgressFormat = 'rezics-bangumi-progress-v1';
const limit = 32 * 1024;
export const bangumiRowLimit = 100;

export async function bangumiIdentity(binding: ChecklistViewerBinding, bytes: ArrayBuffer) {
  const digest = async (input: ArrayBuffer) => {
    const result = await crypto.subtle.digest('SHA-256', input);
    return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
  };
  const owner = JSON.stringify([bangumiProgressFormat, binding.viewer, binding.subjectId, binding.sessionId]);
  return { owner: await digest(new TextEncoder().encode(owner).buffer), source: await digest(bytes) };
}

const hash = v.pipe(v.string(), v.regex(/^[a-f0-9]{64}$/));
const pair = v.strictObject({ entry: v.string(), target: v.pipe(v.string(), v.regex(CANONICAL_ID)) });
const envelope = v.strictObject({
  format: v.literal(bangumiProgressFormat),
  owner: hash,
  source: hash,
  pairs: v.pipe(v.array(pair), v.minLength(1), v.maxLength(bangumiRowLimit)),
});

export function progressBlob(file: BangumiFile) {
  if (!file.identity) throw new Error('Missing source identity');
  const pairs = Array.from(file.pairs, ([entry, target]) => ({ entry, target }));
  const data = v.parse(envelope, { format: bangumiProgressFormat, ...file.identity, pairs });
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  if (blob.size > limit) throw new Error('Progress too large');
  return blob;
}

// Saved pairs only reserve identities. A target never becomes a lookup or a proposed mark.
export async function resumeBangumi(file: BangumiFile, progress: File): Promise<BangumiFile | null> {
  if (!file.identity || file.pairs.size || !progress.size || progress.size > limit) return null;
  const raw = parseCatalogueJson(new Uint8Array(await progress.arrayBuffer()), limit);
  const parsed = v.safeParse(envelope, raw, { abortEarly: true });
  if (!parsed.success) return null;
  const { owner, source, pairs } = parsed.output;
  if (owner !== file.identity.owner || source !== file.identity.source) return null;
  const restored = new Map<string, string>();
  const targets = new Set<string>();
  for (const { entry, target } of pairs) {
    if (!file.entries.has(entry) || restored.has(entry) || targets.has(target)) return null;
    restored.set(entry, target);
    targets.add(target);
  }
  return { ...file, pairs: restored };
}
