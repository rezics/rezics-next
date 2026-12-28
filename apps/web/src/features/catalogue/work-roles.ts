import { m } from '../../paraglide/messages.js';
import { creditField, roleOptions } from './role-options';

const labels = {
  opening: m.work_role_opening,
  ending: m.work_role_ending,
  theme: m.work_role_theme,
  insert: m.work_role_insert,
  background: m.work_role_background,
  soundtrack: m.work_role_soundtrack,
  image: m.work_role_image,
  character: m.work_role_character,
  promo: m.work_role_promo,
  sample: m.work_role_sample,
  depiction: m.work_role_depiction,
  excerpt: m.work_role_excerpt,
  quotation: m.work_role_quotation,
  reference: m.work_role_reference,
  adaptation: m.work_role_adaptation,
  tribute: m.work_role_tribute,
  trailer: m.work_role_trailer,
  mv: m.work_role_mv,
  clip: m.work_role_clip,
};

export function workRoles(id: string, locale: string) {
  return roleOptions(id)?.map((value) => ({ value, label: labels[value]({}, { locale: locale as never }) }));
}

export function contributors(locale: string) {
  return m.subject_credit_contributors({}, { locale: locale as never });
}

export function creditLabel(property: string, locale: string) {
  const o = { locale: locale as never };
  const label = creditField(property);
  if (label === 'subject_credit_role') return m.subject_credit_role({}, o);
  if (label === 'subject_credit_named') return m.subject_credit_named({}, o);
}
