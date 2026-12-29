import { getLocale } from '../paraglide/runtime.js';

export const verificationHref = (id: string, subject?: string) =>
  `/${getLocale()}/accounts/${encodeURIComponent(id)}/verification` +
  (subject ? '?claimSubject=' + encodeURIComponent(subject) : '');
export const penNameApplicationHref = (id: string) => verificationHref(id) + '?claim=pen_name';
export const reviewHref = () => `/${getLocale()}/review/account-verifications`;
