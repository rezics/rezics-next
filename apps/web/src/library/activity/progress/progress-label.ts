import { measureText } from './elapsed-time';
import { m } from '../../../paraglide/messages.js';
import { isLocale, type Locale } from '../../../paraglide/runtime.js';
import type { LibraryCountForms } from '@rezics/definitions';
import type { ProgressFailure, ProgressMode, ProgressState } from './progress-reads';

export function progressFailureMessage(reason: ProgressFailure['reason']): string {
  if (reason === 'unsupported_library_profile') return m.library_progress_unsupported();
  if (reason === 'conflict') return m.library_progress_conflict();
  if (reason === 'forbidden' || reason === 'closed') return m.library_progress_refused();
  if (reason === 'unavailable') return m.library_progress_unavailable();
  return m.library_progress_invalid();
}

export type ProgressLabelInput = {
  mode: ProgressMode;
  unit: string;
  amount: string | null;
  total: string | null;
  completedUnitCount: number;
  locator: string | null;
  position?: string | null;
  unitLabel?: string;
  unitLabelLanguage?: string;
  unitCountForms?: LibraryCountForms;
  dimension?: string;
};

export type ProgressView = { text: string; percent: number | null };

function amountOf(value: string | number | null): number | null {
  if (value === null) return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

/** The amount, in the reader's language, and its share of the total when the session knows one. */
export function progressView(progress: ProgressLabelInput | null, locale: string): ProgressView | null {
  if (!progress) return null;
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
  const options = { locale: locale as Locale };
  const inProgress = { text: m.home_continue_in_progress({}, options), percent: null };

  if (progress.mode === 'cursor_position' && progress.position == null) {
    return progress.locator ? { text: progress.locator, percent: null } : inProgress;
  }

  const amount =
    progress.mode === 'completed_units'
      ? amountOf(progress.completedUnitCount)
      : amountOf(progress.mode === 'cursor_position' ? (progress.position ?? null) : progress.amount);
  if (amount === null) return inProgress;
  // Keep accepted decimal text exact; Number is used only for the visual share and plural category.
  const exact = (value: string | number): string => {
    const text = String(value);
    if (!/^[0-9]+(?:\.[0-9]+)?$/.test(text)) return number.format(Number(value));
    const [integer = '0', fraction] = text.split('.');
    const whole = number.format(BigInt(integer));
    if (!fraction) return whole;
    const separator = number.formatToParts(1.1).find((part) => part.type === 'decimal')?.value ?? '.';
    const digits = new Intl.NumberFormat(locale, { useGrouping: false });
    return `${whole}${separator}${[...fraction].map((digit) => digits.format(Number(digit))).join('')}`;
  };
  const amountText = exact(
    progress.mode === 'completed_units'
      ? progress.completedUnitCount
      : progress.mode === 'cursor_position'
        ? progress.position!
        : progress.amount!,
  );
  const total = amountOf(progress.total);
  const totalText = total === null ? '' : exact(progress.total!);
  if (progress.dimension === 'elapsed_seconds' && progress.mode === 'scalar_amount' && progress.amount !== null) {
    const elapsed = measureText(progress.amount, progress.dimension);
    const duration = progress.total === null ? null : measureText(progress.total, progress.dimension);
    return {
      text: duration === null ? elapsed : `${elapsed} / ${duration}`,
      percent: total === null || total <= 0 ? null : Math.min(100, (amount / total) * 100),
    };
  }
  const percent = progress.dimension === 'percent';
  const withTotal = total !== null && !percent ? `${amountText} / ${totalText}` : null;
  const unitCount = withTotal === null ? amount : total!;
  const countCategory =
    progress.unitLabelLanguage && progress.unitCountForms
      ? new Intl.PluralRules(progress.unitLabelLanguage).select(unitCount)
      : undefined;
  const unitLabel = progress.unitLabel
    ? ((countCategory ? progress.unitCountForms?.[countCategory] : undefined) ?? progress.unitLabel)
    : undefined;
  // An exact historical label may use a different language from the number beside it.
  const unitOptions = isLocale(progress.unitLabelLanguage) ? { locale: progress.unitLabelLanguage } : options;
  const valueText = percent
    ? new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 6 }).format(amount / 100)
    : unitLabel
      ? withTotal === null
        ? m.home_continue_amount({ amount: amountText, unit: unitLabel }, unitOptions)
        : m.home_continue_amount_of_total({ amount: amountText, total: totalText, unit: unitLabel }, unitOptions)
      : (withTotal ?? amountText);
  const share = percent ? amount : total !== null && total > 0 ? (amount / total) * 100 : null;
  return {
    text: valueText,
    percent: share === null ? null : Math.min(100, Math.max(0, share)),
  };
}

/** A numeric cursor describes a position, not a count of completed chapters. */
export function progressRecord(progress: ProgressLabelInput & { state: ProgressState }, locale: string): ProgressView {
  // A finished session may have no measured amount. Only active sessions can still be in progress.
  if (
    progress.state !== 'active' &&
    ((progress.mode === 'scalar_amount' && progress.amount === null) ||
      (progress.mode === 'cursor_position' && progress.position == null && !progress.locator))
  )
    return { text: m.library_progress_measure_absent({}, { locale: locale as Locale }), percent: null };
  const view = progressView(progress, locale)!;
  if (progress.mode !== 'cursor_position' || progress.position == null) return view;
  return { ...view, text: m.library_progress_position({}, { locale: locale as Locale }) + ' · ' + view.text };
}

/** A bare amount can identify a saved position but does not establish the unit's meaning. */
export function shelfProgress(progress: ProgressLabelInput | null | undefined, locale: string) {
  const view = progressView(progress ?? null, locale);
  if (!view) return undefined;
  const unlabeled = progress?.dimension !== 'percent' && !progress?.unitLabel;
  return {
    value: unlabeled || view.percent === null ? null : view.percent / 100,
    label: unlabeled
      ? `${view.text} · ${m.library_progress_unit_unspecified({}, { locale: locale as Locale })}`
      : view.text,
  };
}
