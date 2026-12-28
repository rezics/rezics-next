import { read } from '../../assets/project-read.ts';

const [input, ...extra] = process.argv.slice(2);
if (!input || extra.length) throw new Error('Choose one public REZICS ItemList download.');
const source = await read(input);
if (!source || typeof source !== 'object' || Array.isArray(source)) throw new Error('Expected an ItemList object.');
const list = source as Record<string, unknown>;
const items = list.itemListElement;
if (
  list['@context'] !== 'https://schema.org' ||
  list['@type'] !== 'ItemList' ||
  list.itemListOrder !== 'https://schema.org/ItemListOrderAscending' ||
  !Array.isArray(items) ||
  items.length > 100 ||
  list.numberOfItems !== items.length
)
  throw new Error('Choose a complete public curated list with at most 100 items.');
const identifiers = new Set<string>();
const escape = (text: string) => Bun.escapeHTML(text);
const rows = items
  .map((item: Record<string, unknown>) => {
    if (!item || typeof item !== 'object') throw new Error('Expected a list entry.');
    const { identifier, name, position, url } = item;
    if (
      item['@type'] !== 'ListItem' ||
      typeof identifier !== 'string' ||
      !identifier.trim() ||
      identifiers.has(identifier) ||
      typeof name !== 'string' ||
      !name.trim() ||
      typeof position !== 'number' ||
      !Number.isSafeInteger(position) ||
      typeof url !== 'string' ||
      /[\p{Cc}\p{Cf}\\]/u.test(url + identifier)
    )
      throw new Error('Each occurrence needs its own identifier, name, position and public URL.');
    const address = new URL(url);
    if (address.origin !== 'https://rezics.com' || address.username || address.password || address.href !== url)
      throw new Error('Choose canonical HTTPS links on rezics.com.');
    identifiers.add(identifier);
    const html =
      '<li data-entry="' + escape(identifier) + '"><a href="' + escape(url) + '">' + escape(name) + '</a></li>';
    return { position, html };
  })
  .sort((a, b) => a.position - b.position);
if (rows.some(({ position }, i) => position !== i + 1)) throw new Error('Check missing or repeated positions.');
console.log(['<ol>', ...rows.map(({ html }) => html), '</ol>'].join('\n'));
