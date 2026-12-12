import { pickText } from '@rezics/composition';
import { checkSubjectStructure } from '@rezics/definitions/validate';
import { subjectHref } from '../../subject/subject-href';
import type { TaskRequest } from './encyclopedia-tasks';
import { termsCorrectionAllowed } from './subject-terms';
import { loadCatalogueTerms, readCatalogueTermsAuthority } from './subject-terms-actions';
import { WORK_NAMES_BYTES } from './work-names/model';

export type LabelComparison = {
  state: 'ready';
  revision: number;
  local: string | null;
  aliases: string[];
  others: { language: string; name: string }[];
  href: string;
  editing: 'allowed' | 'denied' | 'unavailable' | 'profile';
};

/** Read one selected identity. Keep only the disclosed sample, never the Terms session or changes. */
export async function readLabelComparison({
  data: { id, locale, expectedReader },
  signal,
}: TaskRequest): Promise<LabelComparison | { state: 'unavailable' }> {
  signal.throwIfAborted();
  const [terms, authority] = await Promise.all([
    loadCatalogueTerms({ data: { id, expectedReader }, signal }),
    readCatalogueTermsAuthority({ data: { expectedReader }, signal }),
  ]);
  signal.throwIfAborted();
  if (terms.state !== 'ready' || terms.snapshot.subject.id !== id || authority.viewer !== 'signed-in')
    return { state: 'unavailable' };
  const { snapshot } = terms;
  const { revision, labels, aliases } = snapshot.subject;
  if (
    !labels ||
    !aliases ||
    typeof labels !== 'object' ||
    typeof aliases !== 'object' ||
    Array.isArray(labels) ||
    Array.isArray(aliases) ||
    new TextEncoder().encode(JSON.stringify({ labels, aliases })).length > WORK_NAMES_BYTES
  )
    return { state: 'unavailable' };
  const checked = checkSubjectStructure({ labels, aliases });
  // A sparse read can have no visible label even though a submitted Subject must have one.
  if (checked.violations.some((v) => v.pointer !== '/labels' || v.code !== 'required')) return { state: 'unavailable' };

  // Fallback is only for the readable slug. The comparison uses exact language keys and roles.
  const href = snapshot.profileHref ?? subjectHref({ id, label: pickText(labels, locale).text }, locale).href;
  return {
    state: 'ready',
    revision,
    local: checked.terms.find((term) => term.language === locale)?.body ?? null,
    aliases: checked.aliasTerms
      .filter((term) => term.language === locale)
      .slice(0, 3)
      .map((term) => term.body),
    others: checked.terms
      .filter((term) => term.language !== locale)
      .slice(0, 3)
      .map((term) => ({ language: term.language, name: term.body })),
    href,
    editing: snapshot.profileHref
      ? 'profile'
      : termsCorrectionAllowed(authority, snapshot)
        ? 'allowed'
        : authority.actions.state === 'ready'
          ? 'denied'
          : 'unavailable',
  };
}
