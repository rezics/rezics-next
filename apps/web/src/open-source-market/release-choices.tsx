import { identifierPreview, identityPeers } from '@rezics/ui/short-identifier';
import { ResourceIdentifier } from '../resource-identifier';

export type ReleaseChoice = { id: string; version: string; targets?: readonly string[]; href?: string | undefined };

export function ReleaseChoices({ items }: { items: readonly ReleaseChoice[] }) {
  const versions = identityPeers(
    items,
    (item) => item.id,
    (item) => [item.version],
  );
  return (
    <ul className="divide-y text-sm">
      {items.map(({ id, version, href, targets }) => {
        const peers = versions.get(id);
        const preview = peers && identifierPreview(id, peers);
        return (
          <li key={id} className="flex min-w-0 flex-wrap items-center gap-x-3 py-1 wrap-anywhere">
            {href ? (
              <a
                href={href}
                aria-label={preview ? version + ' · ' + preview.text : undefined}
                className="ui-control inline-flex min-w-0 items-center font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
              >
                {version}
              </a>
            ) : (
              <span>{version}</span>
            )}
            {preview ? (
              <ResourceIdentifier value={id} preview={preview} label={version} />
            ) : (
              targets && <ResourceIdentifier value={id} label={version} full />
            )}
            {targets && <span className="text-sm text-muted-foreground sm:ms-auto">{targets.join(' · ')}</span>}
          </li>
        );
      })}
    </ul>
  );
}
