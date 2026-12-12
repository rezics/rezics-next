import { needsImageCredit, type CoverSummary } from '@rezics/ui/cover';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';

function safeCreditHref(value: string | undefined): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return;
  }
}

/** Credit stays outside the cover link. Its licence never becomes a licence for the work. */
export function CoverCredit({
  cover,
  locale,
  full = false,
}: {
  cover: Pick<CoverSummary, 'credit' | 'withheld'> | null | undefined;
  locale: string;
  full?: boolean;
}) {
  const credit = cover?.withheld ? null : cover?.credit;
  if (!credit || (!full && !needsImageCredit(credit))) return null;
  const options = { locale: locale as Locale };
  const via = safeCreditHref(credit.via?.url);
  return (
    <span
      className="flex min-w-0 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
      data-cover-credit
    >
      <span className={full ? undefined : 'sr-only'}>{m.subject_cover_credit({}, options)}</span>
      <bdi>{credit.rightsHolder}</bdi>
      {credit.via?.name ? (
        <>
          <span>{m.home_card_credit_via({}, options)}</span>
          {via ? (
            <a
              href={via}
              className="max-w-full text-foreground underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              <bdi>{credit.via.name}</bdi>
            </a>
          ) : (
            <bdi>{credit.via.name}</bdi>
          )}
        </>
      ) : null}
      {credit.license ? <bdi>{credit.license}</bdi> : null}
      {full && Array.isArray(credit.obligations)
        ? credit.obligations.map((obligation, index) =>
            typeof obligation === 'string' ? <bdi key={index}>{obligation}</bdi> : null,
          )
        : null}
    </span>
  );
}
