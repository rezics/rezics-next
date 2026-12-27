import { choiceBlock, readChoice, readVariant, variantBlock } from '@rezics/narrata';
import { signalDesk } from './narrata-trial-fixture';

/** A revised source with one new paragraph and a reordered, newly gated option. */
export function revisedDesk(id: (n: number) => string) {
  const chapter = signalDesk(id);
  const { body } = chapter;
  const content = body.doc.content!.map((block) => {
    const variant = readVariant(block);
    if (variant)
      return variantBlock(
        'new-lamp-light',
        {
          ...variant,
          alternatives: [
            ...variant.alternatives,
            {
              id: 'alternative:' + '2'.repeat(32),
              text: 'The map glows red. You can see a hidden rail line.',
              when: [{ key: 'lamp', op: 'eq', value: 1 }],
            },
          ],
        },
        String(block.attrs?.fallback),
      );
    const point = readChoice(block);
    if (!point || point.options.length !== 3) return block;
    const [quay, stairs, bell] = point.options;
    const options = [stairs!, quay!, { ...bell!, visibleIf: [{ key: 'trust', op: 'ge' as const, value: 2 }] }];
    return choiceBlock('revised-steps', { ...point, options }, options.map((o) => o.label).join(' / '));
  });
  return { ...chapter, body: { ...body, doc: { ...body.doc, content } } };
}
