import { atlasDefinition, isAtlasReference, type AtlasReference } from '@rezics/document/atlas';

export function atlasBlock(node: { type: string; attrs?: Readonly<Record<string, unknown>> }): AtlasReference | null {
  const attrs = node.attrs;
  return node.type === 'extensionBlock' &&
    attrs?.definition === atlasDefinition &&
    attrs.version === '1' &&
    isAtlasReference(attrs.payload)
    ? attrs.payload
    : null;
}
