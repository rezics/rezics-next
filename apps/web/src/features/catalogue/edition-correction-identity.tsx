import type { SubjectRead } from '@rezics/client';
import { editionCorrectionFacts } from '../../subject/reader';

export function EditionCorrectionIdentity({ reading, locale }: { reading: SubjectRead; locale: string }) {
  const identity = editionCorrectionFacts(reading, locale);
  return identity ? <span className="block text-sm font-medium wrap-anywhere">{identity}</span> : null;
}
