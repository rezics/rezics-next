import { editionDescriptionLabel } from '../features/pages/work-description';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { isAssetVersion } from './subject-summary';

/** Different formats and releases can share a name. Keep the exact disclosed version in personal actions. */
export function assetVersionDetail(
  subject: { id: string; type: string; description?: { value: string; language: string } | undefined },
  title: { text: string; lang?: string | undefined },
  locale: string,
) {
  if (!isAssetVersion(subject.type)) return;
  const description = subject.description?.language === (title.lang ?? locale) ? subject.description : undefined;
  return editionDescriptionLabel(description, title.text) ?? shortenIdentifier(subject.id);
}
