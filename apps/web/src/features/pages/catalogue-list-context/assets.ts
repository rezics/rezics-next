import { isAssetShelf } from '../../../library/asset-shelf';
import type { Item, OverviewValue } from '../overview-context';
import { editionDescriptionLabel } from '../work-description';
import { editionCues } from './editions';

/** Decorate only this newly admitted window. A Zone supplies summaries, never a file inventory. */
export function addAssetCues(items: Item[], value: OverviewValue) {
  const assets = items.filter((item) => isAssetShelf(item.type));
  if (!assets.length) return;
  const cues = editionCues(
    assets.map(({ id, label, summary }) => {
      const title = label.text || value.unlabelled;
      const description = summary?.description;
      return {
        id,
        title,
        description:
          description?.language === (label.lang ?? value.locale)
            ? editionDescriptionLabel(description, title)
            : undefined,
      };
    }),
  );
  for (const item of assets) {
    const choice = cues.get(item.id);
    if (choice?.cue) item.notes.push(choice.cue);
    if (choice?.short) item.notes.push(choice.short);
  }
}

export function assetLinkLabel(item: Item, value: OverviewValue) {
  if (item.notes.length && isAssetShelf(item.type))
    return [item.label.text || value.unlabelled, ...item.notes].join(' · ');
}
