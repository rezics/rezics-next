import { blockParagraphsWithoutSpoilers, type DocumentNode } from '@rezics/document';

// Do not turn a concealed ancestor, alternate story branch or media fallback into a study answer.
export function* visiblePassageNodes(
  node: DocumentNode,
  only?: string,
  topLevel = false,
): Generator<{ id: string; text: string; node: DocumentNode; topLevel: boolean }> {
  if (node.attrs?.conceal || node.marks?.some((mark) => mark.type === 'spoiler') || node.type === 'extensionBlock')
    return;
  if (['paragraph', 'heading', 'codeBlock'].includes(node.type)) {
    const id = node.attrs?.id;
    if (typeof id !== 'string' || !id || id.length > 128 || (only && id !== only)) return;
    const text = blockParagraphsWithoutSpoilers(node).join('\n').trim();
    if (text) yield { id, text, node, topLevel };
    return;
  }
  for (const child of node.content ?? []) yield* visiblePassageNodes(child, only, node.type === 'doc');
}

export function* visiblePassages(node: DocumentNode, only?: string): Generator<{ id: string; text: string }> {
  for (const { id, text } of visiblePassageNodes(node, only)) yield { id, text };
}
