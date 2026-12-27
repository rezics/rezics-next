import { identityPeers, identifierPreview } from '@rezics/ui/short-identifier';
import { m } from '../paraglide/messages.js';
import { ResourceIdentifier } from '../resource-identifier';
import type { ContentEditionTerms, ContentPostTerms } from './benefit';
import { historyScope } from './offer-identity';

type Purchase = {
  id: string;
  targetSubjectId: string;
  contentEdition: ContentEditionTerms | null;
  contentPost: ContentPostTerms | null;
};

function reference(label: string, value: string, peers: readonly string[]) {
  return { label, ...identifierPreview(value, peers) };
}

/** Compare purchases on this page even when the same title was bought on different days. */
export function buyerHistoryIdentities<T extends Purchase>(records: readonly T[], title: (record: T) => string) {
  const rows = records.map((record) => {
    const scope = historyScope(record);
    // Only a validated capture has a scope. An absent or conflicting mapping supplies no target.
    const terms = scope ? (record.contentEdition ?? record.contentPost) : null;
    return {
      id: record.id,
      title: title(record),
      scope,
      resource: terms?.benefit.resource,
      version: terms?.delivery === 'fixed-content-edition' ? terms.benefit.version : undefined,
    };
  });
  const titles = identityPeers(
    rows,
    (row) => row.id,
    (row) => [row.title],
  );
  return rows.map(({ id, scope, resource, version }) => {
    const group = new Set(titles.get(id));
    const peers = rows.filter((row) => group.has(row.id) && row.scope === scope);
    const targets = peers.flatMap((row) => row.resource ?? []);
    const target =
      resource && targets.some((other) => other.id !== resource.id)
        ? reference(
            version ? m.creator_edition_details_edition_id() : m.benefit_post_id(),
            resource.id,
            targets.map((other) => other.id),
          )
        : undefined;
    const route =
      resource && targets.some((other) => other.id === resource.id && other.route !== resource.route)
        ? m.access_identity_route() + ' ' + resource.route
        : undefined;
    const versions = peers.flatMap((row) =>
      row.resource?.id === resource?.id && row.resource?.route === resource?.route && row.version ? [row.version] : [],
    );
    const revision =
      version && versions.some((other) => other.revisionId !== version.revisionId)
        ? reference(
            m.creator_edition_details_revision_id(),
            version.revisionId,
            versions.map((other) => other.revisionId),
          )
        : undefined;
    const name = [scope, target?.text, route, revision?.label, revision?.text].filter(Boolean).join(' · ');
    return { scope, target, route, revision, name, repeated: group.size > 0 };
  });
}

export function BuyerHistoryScope({ identity }: { identity: ReturnType<typeof buyerHistoryIdentities>[number] }) {
  const { scope, target, route, revision } = identity;
  if (!scope) return null;
  return (
    <span className="inline-flex min-w-0 flex-wrap items-center gap-x-2 text-foreground">
      {scope}
      {target && <ResourceIdentifier value={target.value} label={target.label} preview={target} />}
      {route && <span>{route}</span>}
      {revision && (
        <span className="inline-flex flex-wrap items-center gap-x-2">
          {revision.label}
          <ResourceIdentifier value={revision.value} label={revision.label} preview={revision} />
        </span>
      )}
    </span>
  );
}

export function OrderReference({ value, peers }: { value: string; peers: readonly string[] }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2">
      {m.order_reference()}
      <ResourceIdentifier value={value} peers={peers} label={m.order_reference()} />
    </span>
  );
}
