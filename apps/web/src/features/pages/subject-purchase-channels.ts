import { languageName } from '../../subject/language';
import { purchaseDestination, type PurchaseChannel } from '../../subject/purchase-channel';
import type { Related } from '../../subject/read-contract';
import { bestRank, pageText, spoilerLevel, type Stmt } from './reading-values';

function qualifier(row: Stmt, id: string, type: string) {
  const matches = row.qualifiers.filter((part) => part.property.id === id);
  const part = matches[0];
  if (!part) return undefined;
  if (
    matches.length !== 1 ||
    part.property.data_type !== type ||
    part.value.type !== 'value' ||
    typeof part.value.content !== 'string' ||
    !part.value.content.trim()
  )
    return null;
  return part.value.content;
}

/** Use only the selected statements and disclosed related labels of the exact page Subject. */
export function subjectPurchaseChannels(
  statements: Stmt[],
  related: Related,
  locale: string,
  readerLevel: number,
): PurchaseChannel[] {
  const channels: PurchaseChannel[] = [];
  const seen = new Set<string>();
  // A preferred value wins only inside its own relation slot, before checking visibility.
  const slots = new Map<string, Stmt[]>();
  for (const row of statements) {
    if (row.value.type !== 'value' || typeof row.value.content !== 'string') continue;
    const key = JSON.stringify([row.value.content, qualifier(row, 'rezics:market', 'wikibase-item')]);
    const slot = slots.get(key);
    if (slot) slot.push(row);
    else slots.set(key, [row]);
  }
  for (const row of Array.from(slots.values()).flatMap(bestRank)) {
    if (
      row.property.id !== 'rezics:distributedOn' ||
      row.property.data_type !== 'wikibase-item' ||
      row.value.type !== 'value' ||
      typeof row.value.content !== 'string' ||
      spoilerLevel(row) > readerLevel
    )
      continue;
    const entry = Object.hasOwn(related, row.value.content) ? related[row.value.content] : undefined;
    if (entry?.type !== 'rezics:Platform') continue;
    const platform = pageText(entry.labels, locale).text.trim();
    const url = qualifier(row, 'rezics:purchaseUrl', 'url');
    const destination = url && purchaseDestination(url);
    const itemId = qualifier(row, 'rezics:platformItemId', 'string');
    const marketId = qualifier(row, 'rezics:market', 'wikibase-item');
    const languageId = qualifier(row, 'schema:inLanguage', 'string');
    if (!platform || !destination || itemId === null || marketId === null || languageId === null) continue;
    const market =
      marketId && Object.hasOwn(related, marketId) && pageText(related[marketId]?.labels, locale).text.trim();
    const language = languageId && languageName(languageId, locale);
    if ((marketId && !market) || (languageId && !language)) continue;
    const key = JSON.stringify([entry.redirect ?? row.value.content, destination.href, marketId, languageId, itemId]);
    if (seen.has(key)) continue;
    seen.add(key);
    channels.push({
      platform,
      url: destination.href,
      ...(itemId ? { itemId } : {}),
      ...(market ? { market } : {}),
      ...(language ? { language } : {}),
    });
  }
  return channels;
}
