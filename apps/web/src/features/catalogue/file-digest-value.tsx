import { ResourceIdentifier } from '../../resource-identifier';
import type { Digest } from './local-file-digest';

export function FileDigestValue({
  size,
  sha256,
  locale,
  full = true,
  peers,
}: Partial<Digest> & { locale: string; full?: boolean; peers?: readonly string[] }) {
  return (
    <div dir="ltr" className="flex min-w-0 flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
      {size !== undefined && <span className="tabular-nums">{new Intl.NumberFormat(locale).format(size)} B</span>}
      {sha256 && (
        <span className="inline-flex min-w-0 max-w-full items-baseline gap-2">
          <span className="shrink-0 text-xs text-muted-foreground">SHA-256</span>
          <ResourceIdentifier value={sha256} label="SHA-256" locale={locale} full={full} peers={peers} />
        </span>
      )}
    </div>
  );
}
