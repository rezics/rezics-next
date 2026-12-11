import { getLocale } from '../paraglide/runtime.js';

export const verificationHref = (id: string) => `/${getLocale()}/accounts/${encodeURIComponent(id)}/verification`;
export const reviewHref = () => `/${getLocale()}/review/account-verifications`;
