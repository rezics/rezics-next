import { identityPeers } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { CopyItem } from './copies-read';

type Platform = Pick<CopyItem, 'platformId' | 'platformLabel'>;

export function copyPlatformPeers(copies: readonly Platform[]) {
  return identityPeers(
    copies.flatMap((copy) => (copy.platformId ? [{ id: copy.platformId, name: copy.platformLabel?.trim() }] : [])),
    (item) => item.id,
    (item) => [item.name || null],
  );
}

export function CopyPlatform({
  platformId,
  platformLabel,
  peers,
}: Platform & { peers?: readonly string[] | undefined }) {
  if (!platformId) return null;
  const label = platformLabel?.trim();
  return (
    <>
      {label && <bdi>{label}</bdi>}
      {(!label || peers) && (
        <>
          {label && ' '}
          <ResourceIdentifier value={platformId} peers={peers} label={m.library_copy_platform()} />
        </>
      )}
    </>
  );
}
