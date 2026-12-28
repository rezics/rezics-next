import type { DocumentNode } from '@rezics/document';

export type FileLink = { label: string; path: string; fragment: string; name: string };

// Decode a component once. Never resolve a URL, turn an encoded separator
// into a folder, or infer the base directory of an opaque document handle.
function destination(href: string) {
  if (href.length > 1024) return;
  const [raw, anchor = '', extra] = href.split('#');
  if (!raw || extra !== undefined) return;
  try {
    const parts = raw.split('/').map((part) => decodeURIComponent(part));
    if (parts.some((part) => !part || /[:?#/\\\p{Cc}\p{Cf}]/u.test(part) || part.trim() !== part)) return;
    const name = parts.at(-1)!;
    const fragment = decodeURIComponent(anchor);
    if (!/\.(?:md|markdown)$/i.test(name) || /[\p{Cc}\p{Cf}]/u.test(fragment)) return;
    return { path: parts.join('/'), fragment, name };
  } catch {
    return;
  }
}

// Use the reader's parsed marks. Fences, inline code and images are not links.
// Keep the block identity so a Preview action can name the right paragraph.
export function fileLinks(doc: DocumentNode) {
  const items: FileLink[] = [];
  const blocks = new Map<string, number[]>();
  let truncated = false;
  function visit(node: DocumentNode) {
    if (truncated || node.attrs?.conceal === true) return;
    if (node.type !== 'heading' && node.type !== 'paragraph') {
      node.content?.forEach(visit);
      return;
    }
    const indices: number[] = [];
    let previous: string | undefined;
    for (const leaf of node.content ?? []) {
      const href = leaf.marks?.find((mark) => mark.type === 'link')?.attrs?.href;
      if (typeof href !== 'string' || !leaf.text || leaf.marks?.some((mark) => mark.type === 'spoiler')) {
        previous = undefined;
        continue;
      }
      if (previous === href) {
        const item = items.at(-1)!;
        item.label = (item.label + leaf.text).slice(0, 512);
        continue;
      }
      previous = undefined;
      const target = destination(href);
      if (!target) continue;
      if (items.length === 64) {
        truncated = true;
        break;
      }
      previous = href;
      indices.push(items.length);
      items.push({ ...target, label: leaf.text.slice(0, 512) });
    }
    if (indices.length && typeof node.attrs?.id === 'string') blocks.set(node.attrs.id, indices);
  }
  visit(doc);
  return { items, blocks, truncated };
}
