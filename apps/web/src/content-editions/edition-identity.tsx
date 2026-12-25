import { ResourceIdentifier } from '../resource-identifier';
import { ResourceDetails } from '../resource-details';
import type { EditionMetadata, EditionSubjectIdentity } from './edition-api';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

export function editionSubjectName(subject?: EditionSubjectIdentity | null): string {
  if (subject?.kind === 'available') return subject.label.value;
  if (subject?.kind === 'withheld') return m.edition_identity_withheld();
  if (subject?.kind === 'missing') return m.edition_identity_missing();
  return m.edition_identity_unavailable();
}

export function editionRevisionDate(value?: string | null): string {
  return value
    ? new Intl.DateTimeFormat(getLocale(), {
        dateStyle: 'long',
        timeStyle: 'short',
        timeZone: 'UTC',
      }).format(new Date(value)) + ' UTC'
    : m.edition_identity_date_missing();
}

/** Edition recognition has no shared control equivalent. Native display metadata
 * is separate from the immutable, selectable technical references. */
export function EditionIdentitySummary({ edition }: { edition: EditionMetadata }) {
  const subject = edition.identity?.subject;
  return (
    <div className="min-w-0 space-y-2">
      <p className="break-words text-lg font-semibold" lang={subject?.label?.language}>
        {editionSubjectName(subject)}
      </p>
      {edition.identity?.revisionCreatedAt && (
        <p className="text-sm text-muted-foreground">
          {m.edition_identity_revision_date({ date: editionRevisionDate(edition.identity.revisionCreatedAt) })}
        </p>
      )}
    </div>
  );
}

export function EditionTechnicalDetails({ edition, reader = false }: { edition: EditionMetadata; reader?: boolean }) {
  const { editionId, targetSubjectId, revisionId, editionRevision, sha256 } = edition;
  const references = [
    { label: reader ? m.content_edition_id() : m.creator_editions_reference(), value: editionId },
    ...(reader ? [] : [{ label: m.creator_editions_subject(), value: targetSubjectId }]),
    { label: reader ? m.content_edition_revision() : m.creator_editions_revision(), value: revisionId },
    { label: m.content_edition_digest(), value: sha256 },
  ];
  const peers = references.map((reference) => reference.value);
  return (
    <ResourceDetails label={reader ? m.content_edition_details() : m.edition_identity_details()}>
      {reader && (
        <>
          <p className="font-medium">{m.content_edition_fixed()}</p>
          <p className="text-sm text-muted-foreground">{m.content_edition_attribution()}</p>
        </>
      )}
      <dl className="divide-y border-t text-sm [&>div]:grid [&>div]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] [&>div]:items-center [&>div]:gap-x-3 [&>div]:py-2 [&_dt]:font-medium">
        {reader && (
          <div>
            <dt>{m.content_edition_licence()}</dt>
            <dd>
              <bdi>{edition.licence}</bdi>
            </dd>
          </div>
        )}
        <div>
          <dt>{m.content_edition_metadata_version()}</dt>
          <dd>{editionRevision}</dd>
        </div>
        {references.map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <ResourceIdentifier value={value} peers={peers} />
            </dd>
          </div>
        ))}
      </dl>
    </ResourceDetails>
  );
}
