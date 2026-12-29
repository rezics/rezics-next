import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../candidate-context';
import { catalogueEntries } from '../catalogue-entry';
import { subjectVisitReturn } from '../../pages/subject-visit-navigation';

function quotationOrigin(value: string, subjectId: string, locale: string, context?: string): string | null {
  if (value.length > 2048 || new TextEncoder().encode(value).byteLength > 2048) return null;
  const accepted = subjectVisitReturn(value, locale);
  if (!accepted || accepted.length > 2048 || new TextEncoder().encode(accepted).byteLength > 2048) return null;
  const url = new URL(accepted, 'https://rezics.invalid');
  const subjectPrefix = `/${encodeURIComponent(locale)}/subjects/${encodeURIComponent(subjectId)}/`;
  if (
    url.origin !== 'https://rezics.invalid' ||
    !url.pathname.startsWith(subjectPrefix) ||
    ['via', 'returnTo', 'quote', 'quotationReturn'].some((key) => url.searchParams.has(key))
  )
    return null;
  const originContexts = url.searchParams.getAll('context');
  const sameContext = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
  if (
    (context === undefined && originContexts.length > 0) ||
    (context !== undefined &&
      !(sameContext(context, candidateContext) && originContexts.length === 0) &&
      (originContexts.length !== 1 || !sameContext(originContexts[0]!, context)))
  )
    return null;
  return accepted;
}

function quotationUnsupportedText(reason: 'realm' | 'context' | 'origin' | 'address', locale: string) {
  const o = { locale: locale as never };
  if (reason === 'realm') return m.quotation_entry_realm_unsupported({}, o);
  if (reason === 'context') return m.quotation_entry_context_unsupported({}, o);
  if (reason === 'origin') return m.quotation_entry_origin_unsupported({}, o);
  return m.quotation_entry_address_unsupported({}, o);
}

/** A Subject can carry one matching public visit. A refused origin must never become an absent one. */
export function subjectQuotationEntry(address: {
  id: string;
  label: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  returnTo?: string | undefined;
}) {
  const { id, locale, context, returnTo } = address;
  const origin = returnTo === undefined ? undefined : quotationOrigin(returnTo, id, locale, context);
  const entry = catalogueEntries.quotations({ ...address, returnTo: origin });
  return 'href' in entry
    ? { ...entry, origin: origin ?? undefined }
    : { ...entry, message: quotationUnsupportedText(entry.unsupported, locale) };
}
