import { m } from '../../../paraglide/messages.js';
import type { ComparisonView } from './address';
import type { Pair } from './projection';
import { comparisonReading, viewChoices, type ComparisonWords } from './reading';
export { commonField, type Presentation, type Section } from './reading';

function viewLabels(locale: string) {
  const o = { locale: locale as never };
  return {
    all: m.subject_compare_all({}, o),
    shared: m.subject_compare_shared({}, o),
    different: m.subject_compare_different({}, o),
    single: m.subject_compare_single({}, o),
  };
}

export function comparisonViews(locale: string) {
  return viewChoices(viewLabels(locale));
}

export function comparisonPresentation(
  pair: Pair,
  locale: string,
  view: ComparisonView,
  context: string,
  realm?: string,
  needs?: string,
) {
  const o = { locale: locale as never };
  const words: ComparisonWords = {
    ...viewLabels(locale),
    needs: m.subject_compare_needs({}, o),
    gone: m.subject_compare_need_gone({}, o),
    needMethod: m.subject_compare_need_method({}, o),
    method: m.subject_compare_method({}, o),
    unnamed: m.subject_value_unlabelled({}, o),
    software: m.subject_compare_need_software({}, o),
    unknown: m.subject_compare_need_unknown({}, o),
    missing: m.subject_compare_missing({}, o),
    matched: m.subject_compare_need_match({}, o),
    empty: m.subject_compare_empty({}, o),
    viewEmpty: m.subject_compare_view_empty({}, o),
    title: m.subject_compare_title({}, o),
    scope: m.subject_compare_scope({}, o),
    exportScope: m.subject_compare_export_scope({}, o),
    link: m.subject_compare_link({}, o),
    why: m.value_why({}, o),
    summary: (shown, total) => m.subject_compare_need_summary({ shown, total }, o),
    prepared: (time) => m.subject_compare_export_time({ time }, o),
  };
  return comparisonReading(words, pair, locale, view, context, realm, needs);
}
