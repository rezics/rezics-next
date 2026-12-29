import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import type { SourceChoice, SourceProblem } from '../../../shared/library-cloud';
import { Identifier } from '../../identifier';

export const problems: Record<SourceProblem, string> = {
  missing: 'Source missing or no longer visible. Retry or remove it from your selection.',
  denied: 'Access denied. Review this device’s Library and Collection permissions.',
  revoked: 'Access expired or was revoked. Sign in again to retry.',
  preparing: 'REZICS is preparing this Collection. Try again shortly.',
  stale: 'This page has changed. Start at the first page again.',
  unavailable: 'Could not read this source. Check the connection and retry.',
};

export function sourcePeers(choices: SourceChoice[]) {
  return identityPeers(
    choices,
    (choice) => choice.source.id,
    (choice) => [choice.title, choice.source.kind, choice.membership],
  );
}

export function sourceTitle(choice: SourceChoice, peers?: readonly string[]) {
  const id = choice.source.id;
  if (choice.title === id) return 'Unnamed collection ' + shortenIdentifier(id, peers);
  return peers ? choice.title + ' ' + shortenIdentifier(id, peers) : choice.title;
}

export function SourceName({ choice, peers }: { choice: SourceChoice; peers: readonly string[] | undefined }) {
  return (
    <div className="row-text">
      <strong className="wrap-anywhere">
        <bdi>{choice.title === choice.source.id ? 'Unnamed collection' : choice.title}</bdi>{' '}
        {(peers || choice.title === choice.source.id) && (
          <Identifier value={choice.source.id} peers={peers} label="Collection" />
        )}
      </strong>
      <span className="muted wrap-anywhere">
        {choice.source.kind === 'shelf'
          ? 'Library shelf'
          : choice.membership === 'curated'
            ? 'Manual Collection'
            : choice.membership === 'dynamic'
              ? 'Dynamic Collection'
              : 'Collection'}
      </span>
    </div>
  );
}
