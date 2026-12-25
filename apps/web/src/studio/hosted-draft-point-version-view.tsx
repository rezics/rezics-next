import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { fullDateTime } from '../threads/byline-time';
import { previewBookAtlas } from '../books/reader/atlas';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import type { EditableHostedChapter } from './hosted-draft-points';
import { releaseSelectionCopy } from './hosted-release-selection-copy';
import { useManuscriptImages } from './manuscript-editor-media';
import { ManuscriptSubjects } from './manuscript-editor-subjects';
import type { PointManuscript, PointVersion } from './hosted-draft-point-version';

export function HostedPointOccurrence({ item, locale }: { item: EditableHostedChapter['item']; locale: Locale }) {
  const options = { locale };
  return (
    <>
      <dt>{m.studio_draft_point_occurrence({}, options)}</dt>
      <dd>
        <bdi className="block">{item.occurrenceId}</bdi>
        <bdi>{item.title}</bdi>
        <span className="studio-help block">
          {m.studio_draft_point_position({ position: new Intl.NumberFormat(locale).format(item.position) }, options)}
          {' · '}
          {m.studio_draft_point_parent({}, options)}:{' '}
          <bdi>{item.parentId ?? m.studio_draft_point_root({}, options)}</bdi>
        </span>
      </dd>
    </>
  );
}

export function HostedPointPin({ item, locale }: { item: EditableHostedChapter['item']; locale: Locale }) {
  const copy = releaseSelectionCopy[locale];
  const { target, selectedLanguage } = item;
  return (
    <span className="studio-help block break-all">
      {'documentId' in target
        ? m.studio_point_manuscript_document({}, { locale })
        : m.studio_root_append_post({}, { locale })}
      {' · '}
      {copy.defaultLanguage} <bdi>{selectedLanguage ?? copy.unlabelledLanguage}</bdi>
      {' · '}
      {m.studio_book_pinned_version({ revision: target.revisionId }, { locale })}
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
      renderExtension={previewBookAtlas}
      document={view.body}
      visitKey={JSON.stringify([version.exact, locale])}
      renderImage={renderImage}
    />
  );
}

export function HostedPointVersion({ version, locale, current, comparison }: Props) {
  const options = { locale };
  const { exact } = version;
  const metadata =
    'view' in version ? (
      <dl className="grid min-w-0 gap-2 sm:grid-cols-[auto_minmax(0,1fr)]">
        <dt>{m.studio_account_review_licence({}, options)}</dt>
        <dd>{version.view.licence}</dd>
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
          renderExtension={previewBookAtlas}
          document={version.body}
          visitKey={JSON.stringify([exact, locale])}
        />
      )}
      <NativeDisclosure label={m.studio_book_history_pinned({}, options)}>
        <dl className="grid min-w-0 gap-2 break-all sm:grid-cols-[auto_minmax(0,1fr)]">
          {'postId' in exact ? (
            <>
              <dt>{m.studio_root_append_post({}, options)}</dt>
              <dd>{exact.postId}</dd>
            </>
          ) : (
            <>
              <dt>{m.studio_draft_point_catalogue({}, options)}</dt>
              <dd>{exact.catalogueId}</dd>
              <dt>{m.studio_point_manuscript_document({}, options)}</dt>
              <dd>{exact.documentId}</dd>
            </>
          )}
          <dt>{m.studio_root_append_revision({}, options)}</dt>
          <dd>{exact.revisionId}</dd>
          <dt>{m.studio_root_append_digest({}, options)}</dt>
          <dd>{exact.sha256}</dd>
        </dl>
        {comparison ? metadata : null}
      </NativeDisclosure>
      {!comparison ? metadata : null}
    </>
  );
}
