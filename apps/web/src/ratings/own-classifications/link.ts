import { classificationSelection, OWN_CLASSIFICATIONS_PATH } from './selection';
import type { ClassificationKey } from './types';

/** Only a retained ballot selects its original pair. A withdrawal returns to the unfiltered list. */
export function ownClassificationsHref(locale: string, original: ClassificationKey | null): string {
  const path = `/${locale}${OWN_CLASSIFICATIONS_PATH}`;
  if (!original) return path;
  return `${path}?${new URLSearchParams(classificationSelection(original))}`;
}
