import { useMemo } from 'react';
import { DocumentBody } from '../document-body';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { useManuscriptImages } from './manuscript-editor-media';
import type { PointManuscript, PointVersion } from './hosted-draft-point-version';

type Props = { version: PointVersion; locale: Locale; current: () => boolean };

function ManuscriptBody({ version, locale, current }: Props & { version: PointManuscript }) {
  const { view, viewer } = version;
  const binding = useMemo(() => ({ viewer, locale }), [viewer, locale]);
  const renderImage = useManuscriptImages(binding, view, current);
  return (
    <DocumentBody
      document={view.body}
      visitKey={JSON.stringify([version.exact, locale])}
      {...(renderImage ? { renderImage } : {})}
    />
  );
}

export function HostedPointVersion({ version, locale, current }: Props) {
  const options = { locale };
  const { exact } = version;
  return (
    <>
      {'savedAt' in version ? <time dateTime={version.savedAt}>{version.savedAt}</time> : null}
      {'view' in version && version.view.headRevisionId !== exact.revisionId ? (
        <p role="status">{m.studio_point_manuscript_newer({}, options)}</p>
      ) : null}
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
        {'view' in version ? (
          <>
            <dt>{m.studio_account_review_licence({}, options)}</dt>
            <dd>{version.view.licence}</dd>
          </>
        ) : null}
      </dl>
      {'view' in version ? (
        <ManuscriptBody version={version} locale={locale} current={current} />
      ) : (
        <DocumentBody document={version.body} visitKey={JSON.stringify([exact, locale])} />
      )}
    </>
  );
}
