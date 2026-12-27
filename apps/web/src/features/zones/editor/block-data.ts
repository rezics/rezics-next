import type { CompositionDocument } from '@rezics/composition';
import { fromComposition } from '../../pages/editor-config';

// The general adapter represents untagged strings under English. Keep original Zone
// title and paragraph strings intact until the author supplies the source language.
export function zoneBlockData(document: CompositionDocument) {
  const data = fromComposition(document);
  for (const [index, block] of data.content.entries()) {
    const text = document.content[index]?.props.text;
    if ((block.type === 'Heading' || block.type === 'Text') && typeof text === 'string') {
      block.props.text = text;
      delete block._localizedValues;
    }
  }
  return data;
}
