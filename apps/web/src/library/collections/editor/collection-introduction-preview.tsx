import { DocumentBody } from '../../../document-body';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { ResourceIdentifier } from '../../../resource-identifier';
import { exactRevisionHref } from '../../../threads/exact-revision-href';
import type { CollectionIntroduction } from '../collection-introduction';

export function IntroductionPreview({ value }: { value: Partial<CollectionIntroduction> | undefined }) {
  if (!value?.description && !value?.about && !value?.aboutUnavailable) return null;
  return (
    <div className="min-w-0 space-y-2 wrap-anywhere">
      {value.description && (
        <div dir="auto" className="max-w-prose">
          <DocumentBody
            document={value.description}
            locale={getLocale()}
            labels={{ revealSpoiler: m.thread_reveal_spoiler() }}
          />
        </div>
      )}
      {value.about ? (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
          <a
            className="underline underline-offset-4"
            href={exactRevisionHref(value.about, getLocale())}
            target="_blank"
            rel="noopener"
          >
            {m.collection_about_post()} ({value.about.language})
          </a>
          <ResourceIdentifier label={m.edition_publication_open_revision()} value={value.about.revisionId} />
        </div>
      ) : value.aboutUnavailable ? (
        <p className="text-sm text-muted-foreground">{m.collection_about_unavailable()}</p>
      ) : null}
    </div>
  );
}
