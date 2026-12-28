import type { DocumentNode } from '@rezics/document';

export type FileLink = { label: string; path: string; fragment: string; name: string };

// Decode a component once. Never resolve a URL, turn an encoded separator
// into a folder, or infer the base directory of an opaque document handle.
function destination(href: string) {
  // The Markdown parser escapes stray percent signs as %25. Omit
  // ambiguous escapes, but leave double-encoded components encoded once.
  if (href.length > 1024 || /%25(?![a-f0-9]{2})/iu.test(href)) return;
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

  function visit(node: DocumentNode) {
    if (node.attrs?.conceal === true) return;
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
      previous = href;
      indices.push(items.length);
      items.push({ ...target, label: leaf.text.slice(0, 512) });
    }
    // Limit extra controls in a dense preview. File links pages the entire excerpt.
    if (blocks.size < 64 && indices.length && typeof node.attrs?.id === 'string') blocks.set(node.attrs.id, indices);
  }
  visit(doc);
  return { items, blocks };
}
