import { pickText } from '@rezics/composition';
import type { SubjectRead } from '@rezics/client';

/** Keep the same published namesakes beside a relation from its current row through review. */
export function relationTargetPeers(related: SubjectRead['related'], target: string, label: string, locale: string) {
  return label
    ? Object.keys(related).filter((id) => id !== target && pickText(related[id]?.labels ?? {}, locale).text === label)
    : [];
}
