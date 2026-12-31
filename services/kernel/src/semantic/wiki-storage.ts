import type { Release } from '@rezics/definitions';
import type { CommandTransaction } from '../command/command.ts';
import { reconcileWikiImages } from '../content/cover-reference.ts';
import { SubjectInputError, type Statement } from './item.ts';
import { effectiveGlobalSlotFactsBatch } from './slots.ts';
import { withPublicStatementReader } from './statement-reader.ts';

/** Hold the Subject write lock through both the editorial change and its storage projection.
 * Neither rejected history, a Realm override nor a moderator's private view is a public use.
 * Read both bounded selections because one image can occur in both, or in several crops. */
export async function reconcileWikiArtwork(
  tx: CommandTransaction,
  subject: string,
  type: string,
  release: Release,
  change: { property: string; candidates: ReadonlySet<string> } | { visible: boolean } = { visible: true },
) {
  const slots = ['schema:image', 'rezics:galleryImage'].map((property) => ({ subject, property }));
  const views = await withPublicStatementReader(() => effectiveGlobalSlotFactsBatch(tx, slots));
  const replacement = 'property' in change ? change : undefined;
  const images = (index: number) => {
    const { property } = slots[index]!;
    if (!release.types[type]?.properties.includes(property) || release.properties[property]?.datatype !== 'media')
      return [];
    const facts = views[index]!.facts;
    // A deleted or retracted candidate cannot acquire an uncharged adoption on restoration.
    if (
      replacement?.property === property &&
      (facts.length !== replacement.candidates.size ||
        facts.some(({ statement_id }) => !statement_id || !replacement.candidates.has(statement_id)))
    )
      throw new SubjectInputError([{ pointer: '/selection', code: 'unsupported' }]);
    return facts.flatMap(({ body, statement_id }) => {
      const { value, rank } = body as Statement;
      if (!statement_id || rank === 'deprecated' || value.type !== 'value' || typeof value.content !== 'string')
        return [];
      return [value.content];
    });
  };
  const covers = images(0);
  const screenshots = images(1);
  await reconcileWikiImages(tx, subject, {
    type,
    visible: 'visible' in change ? change.visible : true,
    covers,
    screenshots,
    adopted: replacement ? (replacement.property === 'schema:image' ? covers : screenshots) : [],
  });
}
