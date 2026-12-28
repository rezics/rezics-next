import { m } from '../paraglide/messages.js';
import { isLocale } from '../paraglide/runtime.js';
import { downloadLocalBlob } from './local-download';

export type TransferNotice = string | { manual: string };

// A browser can accept a delayed click that Desktop declines. Neither returns a save receipt.
export function downloadReviewedText(
  text: string,
  filename: 'rezics-reading-report.txt' | 'ratings-and-reviews.txt',
  locale: string,
  select: string,
): TransferNotice {
  const options = { locale: isLocale(locale) ? locale : 'en' } as const;
  try {
    const delayed = navigator.userActivation?.isActive === false;
    downloadLocalBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), filename);
    const guidance = m.download_checked_text({ select }, options);
    return delayed ? { manual: guidance } : guidance;
  } catch {
    return { manual: m.download_manual_copy({ select }, options) };
  }
}
