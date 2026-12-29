import { referenceId as uuid } from '../../subject/pasted-reference';
import { subjectHref } from '../../subject/subject-href';
import type { ValueAddress } from './value-address';
import { valueLink } from './value-link';

/** Localize the overview here so callers with a resolved URL can use valueLink without generated messages. */
export function valueExplanationHref(
  address: ValueAddress & { title: string },
  locale: string,
  realm = address.realm,
): string {
  const overview = subjectHref({ id: address.id, label: address.title }, locale).href;
  return valueLink(overview, address, realm && uuid.test(realm) ? realm : undefined);
}
