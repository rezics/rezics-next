import { documentProse } from '@rezics/document';
import { DocumentSpoiler } from '@rezics/editor/reader';
import { useMemo, type ReactNode } from 'react';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { ExactPostVisit } from './exact-post-visit';
import type { ExactRevisionIdentity } from './exact-revision';
import { PostSubjectLink } from './post-prose-text';
import { isPublicationScopeId } from './publication-scope';
import { PreviewScope, usePreviews } from './subject-boards/preview-scope';

type Props = {
  identity: ExactRevisionIdentity;
  locale: string;
  subjectId?: string | undefined;
  language?: string | undefined;
  pending?: ReactNode;
  children: (text: ReactNode) => ReactNode;
};

function SubjectMention({ subjectId, text, locale }: { subjectId: string; text: string; locale: string }) {
  const record = usePreviews(isPublicationScopeId(subjectId) ? [subjectId] : []).get(subjectId);
  const label = record?.id === subjectId && (text || (!record.unlabelled && record.title.trim()));
  return label ? <PostSubjectLink subjectId={subjectId} label={label} locale={locale} /> : '…';
}

/** The card keeps its text layout and gallery. Only the expanded prose needs a fresh reader-bound visit. */
export function ExactPostProse({ identity, locale, subjectId, language, pending, children }: Props) {
  const options = { locale: locale as Locale };
  const unavailable = <p role="status">{m.exact_revision_unavailable({}, options)}</p>;
  const prose = useMemo(
    () => (subjectId && language ? { subjectId, language } : (true as const)),
    [subjectId, language],
  );
  if (subjectId !== undefined && prose === true) return unavailable;
  return (
    <ExactPostVisit
      identity={identity}
      locale={locale}
      prose={prose}
      pending={pending ?? <p role="status">{m.exact_revision_loading({}, options)}</p>}
      unavailable={unavailable}
    >
      {({ page, readingIdentity }) => {
        const runs = documentProse(page.revision.body, (id) => '@' + (page.mentions[id]?.handle ?? ''));
        if (!runs.length) return unavailable;
        const body = runs.map(({ text, spoiler, subjectId }, index) => {
          const content = subjectId ? (
            <SubjectMention key={index} subjectId={subjectId} text={text} locale={locale} />
          ) : (
            text
          );
          return spoiler ? (
            <DocumentSpoiler
              key={index}
              label={m.thread_reveal_spoiler({}, options)}
              hideLabel={m.subject_spoiler_hide({}, options)}
              allowRehide
            >
              {content}
            </DocumentSpoiler>
          ) : (
            content
          );
        });
        return <PreviewScope identity={readingIdentity}>{children(body)}</PreviewScope>;
      }}
    </ExactPostVisit>
  );
}
