import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { useContext } from 'react';
import { ResourceDetails } from '../../resource-details';
import { IdentifierDetail, ResourceIdentifier } from '../../resource-identifier';
import { m } from '../../paraglide/messages.js';
import { CollectionTitle } from './collection-title';
import { routedId } from '../reference';
import type { AccessSnapshot, Identity, Subject } from './model';
export function resourceLabel(type: string) {
  if (type === 'library.collection') return m.library_following_kind_collection();
  if (type === 'community.realm') return m.realm_resource_label();
  return m.access_resource();
}

/** Exact references are supplied by the current DTO, never resolved by this presentation. */
export function IdentityFacts({ entries }: { entries: ReadonlyArray<readonly [string, string | number]> }) {
  return (
    <dl className="grid min-w-0 gap-3 text-sm">
      {entries.map(([name, value]) =>
        routedId(value) ? (
          <IdentifierDetail key={name} label={name} value={value} />
        ) : (
          <div key={name} className="min-w-0">
            <dt className="text-muted-foreground">{name}</dt>
            <dd
              tabIndex={0}
              className="min-w-0 select-all break-all whitespace-normal font-mono text-xs focus-visible:outline-2 focus-visible:outline-ring"
            >
              {value}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

export function IdentityDetails({ entries }: { entries: ReadonlyArray<readonly [string, string | number]> }) {
  return (
    <ResourceDetails label={m.access_identity_details()}>
      <IdentityFacts entries={entries} />
    </ResourceDetails>
  );
}

export function identityLabel(identity: Identity | undefined) {
  if (identity?.state === 'deleted') return m.access_deleted_account();
  if (identity?.state !== 'active') return m.access_unknown_account();
  return identity.displayName
    ? `${identity.displayName}${identity.handle ? ` (@${identity.handle})` : ''}`
    : identity.handle
      ? `@${identity.handle}`
      : m.access_unknown_account();
}

export function resourceName(page: AccessSnapshot): string {
  if (page.resource.type === 'library.collection') return m.library_following_kind_collection();
  if (page.resource.id === PAGE_GLOBAL_CONTEXT) return m.context_global();
  const identity = page.identities.find((item) => item.id === page.resource.id);
  return identity?.state === 'active' && (identity.displayName || identity.handle)
    ? identityLabel(identity)
    : resourceLabel(page.resource.type);
}

export function identityName(identity: Identity | undefined) {
  if (identity?.state === 'deleted') return m.access_deleted_account();
  if (identity?.state !== 'active') return m.access_unknown_account();
  return identity.displayName || (identity.handle ? `@${identity.handle}` : m.access_unknown_account());
}

export function subjectTitle(subject: Subject, identity: Identity | undefined) {
  if (subject.kind === 'active_accounts') return m.access_active_accounts();
  if (subject.kind === 'realm') return subject.role === 'owner' ? m.access_realm_owners() : m.access_realm_members();
  const name = identityName(identity);
  return subject.kind === 'organization'
    ? `${name} · ${subject.role === 'owner' ? m.access_org_owners() : m.access_org_members()}`
    : name;
}

export function subjectIdentity(page: AccessSnapshot, subject: Subject) {
  return subject.kind === 'account' || subject.kind === 'organization'
    ? page.identities.find((item) => item.id === subject.id)
    : undefined;
}

export function needsReference(identity: Identity | undefined, page: AccessSnapshot) {
  if (identity?.state !== 'active') return true;
  if (identity.handle) return false;
  return (
    !identity.displayName ||
    page.identities.some(
      (other) => other.id !== identity.id && other.state === 'active' && other.displayName === identity.displayName,
    )
  );
}

export function subjectPeers(page: AccessSnapshot) {
  return page.grants.flatMap((grant) => (grant.subject.kind === 'active_accounts' ? [] : [grant.subject.id]));
}

export function SubjectName({
  subject,
  page,
  selected,
}: {
  subject: Subject;
  page: AccessSnapshot;
  selected?: Identity | null | undefined;
}) {
  const identity =
    subject.kind !== 'active_accounts' && selected?.id === subject.id ? selected : subjectIdentity(page, subject);
  return (
    <>
      <bdi>{subjectTitle(subject, identity)}</bdi>
      {identity?.state === 'active' && identity.displayName && identity.handle && (
        <bdi className="ms-2 font-normal text-muted-foreground">@{identity.handle}</bdi>
      )}
      {(subject.kind === 'account' || subject.kind === 'organization') && needsReference(identity, page) && (
        <>
          {' '}
          <ResourceIdentifier value={subject.id} peers={subjectPeers(page)} label={m.access_recipient()} />
        </>
      )}
    </>
  );
}

export function ResourceReference({ page }: { page: AccessSnapshot }) {
  const { id } = page.resource;
  if (page.resource.type === 'library.collection')
    return <ResourceIdentifier value={id} label={m.library_following_kind_collection()} />;
  const identity = page.identities.find((entry) => entry.id === id);
  return id !== PAGE_GLOBAL_CONTEXT && needsReference(identity, page) ? (
    <ResourceIdentifier value={id} label={m.access_resource()} />
  ) : null;
}

export function ResourceIdentity({ page, heading = false }: { page: AccessSnapshot; heading?: boolean }) {
  const label = useContext(CollectionTitle);
  const collection = page.resource.type === 'library.collection';
  const name = label ? (heading ? label.title : label.preview) : resourceName(page);
  const Title = heading ? 'h2' : 'span';
  return (
    <>
      {!heading && label && (
        <span className="font-normal text-muted-foreground">{m.library_following_kind_collection()} · </span>
      )}
      <Title className={heading ? 'text-lg font-semibold' : 'font-semibold text-foreground'}>
        <bdi>{name}</bdi>
      </Title>{' '}
      <ResourceReference page={page} />
      {collection && (!label || label.curator) && (
        <span className="block text-sm font-normal text-muted-foreground">
          {label ? (
            <>
              {m.library_destination_curator()} <bdi>{label.curator}</bdi>
            </>
          ) : label === undefined ? (
            m.candidate_loading()
          ) : (
            m.library_archive_present_title_unavailable()
          )}
        </span>
      )}
    </>
  );
}

export function IdentityDisclosure({ entries }: { entries: ReadonlyArray<readonly [string, string | number]> }) {
  return (
    <details className="min-w-0 text-sm">
      <NativeDisclosureSummary className="ui-control cursor-pointer content-center text-muted-foreground">
        {m.access_identity_details()}
      </NativeDisclosureSummary>
      <IdentityFacts entries={entries} />
    </details>
  );
}

export function GrantIdentity({
  page,
  subject,
  selected,
  details,
}: {
  page: AccessSnapshot;
  subject: Subject;
  selected?: Identity | null | undefined;
  details: ReadonlyArray<readonly [string, string]>;
}) {
  const { accountId, principalId } = page.authority;
  const collection = useContext(CollectionTitle);
  const actor = page.identities.find((entry) => entry.id === accountId);
  const principal = page.identities.find((entry) => entry.id === principalId);
  const peers = [accountId, ...(principalId ? [principalId] : []), ...subjectPeers(page)];
  return (
    <div className="min-w-0 space-y-1 text-sm">
      <div className="grid min-w-0 gap-x-5 gap-y-3 wrap-anywhere @2xl:grid-cols-2 @4xl:grid-cols-3">
        <div>
          <p className="text-muted-foreground">
            {m.access_recipient()}
            {subject.kind === 'organization' && <> · {m.access_organization_group()}</>}
          </p>
          <p className="font-semibold text-base">
            <SubjectName subject={subject} page={page} selected={selected} />
          </p>
          {subject.kind === 'active_accounts' && <p>{m.access_active_accounts_description()}</p>}
        </div>
        <div>
          <p className="text-muted-foreground">{m.access_resource()}</p>
          <p className="font-semibold text-base">
            <ResourceIdentity page={page} />
          </p>
        </div>
        <div className="@2xl:@max-4xl:col-span-full">
          <p>
            {m.access_acting_as({ name: identityLabel(actor) })}{' '}
            {needsReference(actor, page) && (
              <ResourceIdentifier value={accountId} peers={peers} label={m.access_identity_acting_id()} />
            )}
          </p>
          {principalId && (
            <p>
              {m.access_delegated_by({ name: identityLabel(principal) })}{' '}
              {needsReference(principal, page) && (
                <ResourceIdentifier value={principalId} peers={peers} label={m.access_identity_principal_id()} />
              )}
            </p>
          )}
        </div>
      </div>
      <IdentityDisclosure
        entries={[
          ...(subject.kind !== 'active_accounts' ? [[m.access_identity_subject_id(), subject.id] as const] : []),
          ...(collection && collection.preview !== collection.title
            ? [[m.library_collection_title(), collection.title] as const]
            : []),
          [m.access_identity_resource_id(), page.resource.id],
          [m.access_identity_acting_id(), accountId],
          ...(principalId ? [[m.access_identity_principal_id(), principalId] as const] : []),
          ...details,
        ]}
      />
    </div>
  );
}
