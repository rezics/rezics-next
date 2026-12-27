import settings from '../../../../project.inlang/settings.json' with { type: 'json' };
import { describeTime, nativeTime } from '../../../subject/native-time';
import { fieldLabel } from '../../pages/reading-values';
import { creditField, roleOptions } from '../role-options';
import type { ComparisonLabels } from './projection';
import type { ComparisonWords } from './reading';

/** Compare uses literal messages and named placeholders from the checked-in Web catalogue. */
export async function comparisonLanguage(locale: string) {
  if (!settings.locales.includes(locale)) return;
  const { default: catalogue } = await import(`../../../../messages/${locale}.json`);
  function message(key: string, parts: Record<string, string | number> = {}) {
    const text: unknown = catalogue[key];
    if (typeof text !== 'string') throw new Error('Unavailable comparison label');
    return text.replace(/\{(\w+)\}/gu, (_, name: string) => {
      if (!Object.hasOwn(parts, name)) throw new Error('Unavailable comparison label');
      return String(parts[name]);
    });
  }

  const words: ComparisonWords = {
    all: message('subject_compare_all'),
    shared: message('subject_compare_shared'),
    different: message('subject_compare_different'),
    single: message('subject_compare_single'),
    needs: message('subject_compare_needs'),
    gone: message('subject_compare_need_gone'),
    needMethod: message('subject_compare_need_method'),
    method: message('subject_compare_method'),
    unnamed: message('subject_value_unlabelled'),
    software: message('subject_compare_need_software'),
    unknown: message('subject_compare_need_unknown'),
    missing: message('subject_compare_missing'),
    matched: message('subject_compare_need_match'),
    empty: message('subject_compare_empty'),
    viewEmpty: message('subject_compare_view_empty'),
    title: message('subject_compare_title'),
    scope: message('subject_compare_scope'),
    exportScope: message('subject_compare_export_scope'),
    link: message('subject_compare_link'),
    why: message('value_why'),
    summary: (shown, total) => message('subject_compare_need_summary', { shown, total }),
    prepared: (time) => message('subject_compare_export_time', { time }),
  };
  const labels: ComparisonLabels = {
    detailFieldLabel: (property, label) =>
      property === 'schema:contributor'
        ? { text: message('subject_credit_contributors'), lang: undefined }
        : fieldLabel(label, locale),
    creditLabel(property) {
      const key = creditField(property);
      return key && message(key);
    },
    workRole(property, value) {
      if (roleOptions(property)?.some((choice) => choice === value)) return message('work_role_' + value);
    },
    time(content) {
      const time = nativeTime(content);
      if (time.state !== 'supported') return;
      return describeTime(time, {
        year: message('time_precision_year'),
        month: message('time_precision_month'),
        day: message('time_precision_day'),
        gregorian: message('time_calendar_gregorian'),
        julian: message('time_calendar_julian'),
        missing: message('time_not_set'),
        timezone: (minutes) => message('time_timezone', { minutes }),
        uncertainty: (before, after) => message('time_uncertainty', { before, after }),
        time: (parts) => message('time_value', parts),
      });
    },
  };
  return { labels, words };
}
