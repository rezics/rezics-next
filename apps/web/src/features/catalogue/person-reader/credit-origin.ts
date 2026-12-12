import { subjectVisitReturn } from '../../pages/subject-visit-navigation';
import { creditReturn } from '../credit-inspection/navigation';

/** The biography can offer a visit, never infer a credit from a name or authorize its disclosure. */
export function personCreditOrigin(
  currentHref: string | undefined,
  person: string,
  locale: string,
  context: string,
  realm?: string,
) {
  if (!currentHref?.startsWith(`/${locale}/subjects/${person}/`)) return;
  const origin = 'https://rezics.invalid';
  const page = new URL(currentHref, origin);
  const path = page.pathname.split('/');
  if (
    page.origin !== origin ||
    path.length !== 5 ||
    path[3] !== person ||
    !path[4] ||
    (page.searchParams.get('realm') ?? undefined) !== realm ||
    (page.searchParams.has('context') && page.searchParams.get('context') !== context) ||
    page.searchParams.getAll('via').length !== 1
  )
    return;
  const accepted = subjectVisitReturn(page.searchParams.get('via'), locale);
  if (!accepted) return;
  const source = new URL(accepted, origin);
  const locator = creditReturn(source.hash);
  if (
    !locator?.statement ||
    locator.context !== context ||
    source.pathname.split('/')[3] !== person ||
    !source.pathname.endsWith('/works') ||
    !source.searchParams.get('node') ||
    (source.searchParams.has('context') && source.searchParams.get('context') !== context) ||
    (source.searchParams.get('realm') ?? undefined) !== realm
  )
    return;
  return accepted;
}
