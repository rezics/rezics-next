export type ZoneStatisticData = {
  count: number;
  label: string;
  href: string;
  locale?: string;
  lang?: string;
};

/** One disclosed population, with a link to inspect the same records. */
export function ZoneStatistic({ statistic }: { statistic?: ZoneStatisticData | undefined }) {
  if (!statistic) return null;
  const { count, label, href, locale, lang } = statistic;
  if (
    !Number.isSafeInteger(count) ||
    count < 0 ||
    !label.trim() ||
    !href.startsWith('/') ||
    href.startsWith('//') ||
    href.includes('\\')
  )
    return null;
  const display = count.toLocaleString(locale ?? 'en');
  return (
    <a
      data-zone-statistic
      href={href}
      aria-label={`${display} ${label}`}
      lang={lang}
      className="group me-1 inline-flex min-h-10 max-w-32 shrink-0 flex-col items-end justify-center rounded-sm text-end leading-tight tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring pointer-coarse:min-h-11"
    >
      <strong className="text-base leading-tight font-semibold">{display}</strong>
      <span className="text-xs font-medium text-muted-foreground underline-offset-2 group-hover:text-foreground group-hover:underline wrap-anywhere">
        {label}
      </span>
    </a>
  );
}
