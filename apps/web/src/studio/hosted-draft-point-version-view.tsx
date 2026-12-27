import type { HostedOutlineWindowPage } from './hosted-contract';
import { RevisionReference } from './version-reference';
import { IdentifierDetail, ResourceIdentifier } from '../resource-identifier';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { fullDateTime } from '../threads/byline-time';
import { previewStudioExtension } from './draft-preview';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { EditableHostedChapter } from './hosted-draft-points';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { useManuscriptImages } from './manuscript-editor-media';
import { manuscriptCopy } from './manuscript-editor-copy';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import type { PointManuscript, PointVersion } from './hosted-draft-point-version';

/** The bounded window can begin below a parent which was never disclosed. */
export function OutlineParent({
  page,
  parentId,
  locale,
}: {
  page: HostedOutlineWindowPage | undefined;
  parentId: string | null;
  locale: Locale;
}) {
  if (!parentId) return <>{m.studio_draft_point_root({}, { locale })}</>;
  const items = page?.items ?? [];
  const parent = items.find((item) => item.kind === 'part' && item.occurrenceId === parentId);
  const name = parent?.availability === 'available' ? parent.title : undefined;
  const peers = items.flatMap((item) => (item.parentId ? [item.parentId] : []));
  const duplicate =
    name &&
    items.some(
      (item) =>
        item.kind === 'part' &&
        item.availability === 'available' &&
        item.occurrenceId !== parentId &&
        item.title === name,
    );
  return (
    <>
      {name && <bdi>{name}</bdi>}{' '}
      {(!name || duplicate) && (
        <ResourceIdentifier
          value={parentId}
          peers={peers}
          label={m.studio_draft_point_parent({}, { locale })}
          locale={locale}
        />
      )}
    </>
  );
}

export function HostedPointOccurrence({ item, locale }: { item: EditableHostedChapter['item']; locale: Locale }) {
  const options = { locale };
  return (
    <>
      <dt>{m.studio_draft_point_kind_chapter({}, options)}</dt>
      <dd>
        <bdi>{item.title}</bdi>{' '}
        <ResourceIdentifier
          label={m.studio_draft_point_occurrence({}, options)}
          value={item.occurrenceId}
          locale={locale}
        />
        <span className="studio-help block">
          {m.studio_draft_point_position({ position: new Intl.NumberFormat(locale).format(item.position) }, options)}
          {' · '}
          {m.studio_draft_point_parent({}, options)}:{' '}
          {item.parentId ? (
            <ResourceIdentifier
              label={m.studio_draft_point_parent({}, options)}
              value={item.parentId}
              locale={locale}
            />
          ) : (
            m.studio_draft_point_root({}, options)
          )}
        </span>
      </dd>
    </>
  );
}

export function HostedPointPin({ item, locale }: { item: EditableHostedChapter['item']; locale: Locale }) {
  const copy = releaseSelectionCopy[locale];
  const { target, selectedLanguage } = item;
  return (
    <span className="studio-help block wrap-anywhere">
      {'documentId' in target
        ? m.studio_point_manuscript_document({}, { locale })
        : m.studio_root_append_post({}, { locale })}
      {' · '}
      <bdi>{selectedLanguage ?? copy.unlabelledLanguage}</bdi>
      {' · '}
      <RevisionReference message={m.studio_book_pinned_version} value={target.revisionId} locale={locale} />
    </span>
  );
}

type Props = {
  comparison?: 'current' | 'next' | undefined;
  version: PointVersion;
  locale: Locale;
  current: () => boolean;
};

function ManuscriptBody({ version, locale, current }: Props & { version: PointManuscript }) {
  const { view, viewer } = version;
  const renderImage = useManuscriptImages({ viewer, locale }, view, current);
  return (
    <DocumentBody
      renderExtension={previewStudioExtension}
      document={view.body}
      visitKey={JSON.stringify([version.exact, locale])}
      renderImage={renderImage}
    />
  );
}

export function HostedPointVersion({ version, locale, current, comparison }: Props) {
  const options = { locale };
  const { exact } = version;
  const usesTerms = 'view' in version && version.view.licence === 'LicenseRef-rezics-terms';
  const metadata =
    'view' in version ? (
      <dl className="grid min-w-0 gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{m.studio_account_review_licence({}, options)}</dt>
        <dd>{usesTerms ? manuscriptCopy[locale].terms : version.view.licence}</dd>
        <dt>{m.own_drafts_subjects({}, options)}</dt>
        <dd className="min-w-0">
          {version.view.subjectIds.length ? (
            <ManuscriptSubjects
              key={JSON.stringify([version.viewer, version.exact, locale])}
              subjectIds={version.view.subjectIds}
              locale={locale}
              current={current}
            />
          ) : (
            m.studio_book_history_none({}, options)
          )}
        </dd>
      </dl>
    ) : null;
  return (
    <>
      {'savedAt' in version ? (
        <time dateTime={version.savedAt} className="studio-help">
          {fullDateTime(version.savedAt, locale)}
        </time>
      ) : null}
      {comparison !== 'current' && 'view' in version && version.view.headRevisionId !== exact.revisionId ? (
        <p role="status">{m.studio_point_manuscript_newer({}, options)}</p>
      ) : null}
      {'view' in version ? (
        <ManuscriptBody version={version} locale={locale} current={current} />
      ) : (
        <DocumentBody
          renderExtension={previewStudioExtension}
          document={version.body}
          visitKey={JSON.stringify([exact, locale])}
        />
      )}
      <NativeDisclosure label={m.studio_book_history_pinned({}, options)}>
        <dl className="grid min-w-0 gap-2 break-all">
          {'postId' in exact ? (
            <>
              <IdentifierDetail label={m.studio_root_append_post({}, options)} value={exact.postId} />
            </>
          ) : (
            <>
              <IdentifierDetail label={m.studio_draft_point_catalogue({}, options)} value={exact.catalogueId} />
              <IdentifierDetail label={m.studio_point_manuscript_document({}, options)} value={exact.documentId} />
            </>
          )}
          <IdentifierDetail label={m.studio_root_append_revision({}, options)} value={exact.revisionId} />
          {usesTerms && (
            <div>
              <dt>{m.studio_article_licence_value({}, options)}</dt>
              <dd>{version.view.licence}</dd>
            </div>
          )}
          <div>
            <dt>{m.studio_root_append_digest({}, options)}</dt>
            <dd className="select-all">{exact.sha256}</dd>
          </div>
        </dl>
        {comparison ? metadata : null}
      </NativeDisclosure>
      {!comparison ? metadata : null}
    </>
  );
}
