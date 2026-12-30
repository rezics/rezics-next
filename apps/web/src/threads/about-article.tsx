import { DisclosureSection } from '@rezics/ui/native-disclosure';
import type { ReactNode } from 'react';
import type { AboutPlacement } from '../about-post';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ExactPostVisit } from './exact-post-visit';
import { exactRevisionHref } from './exact-revision-href';
import { RevisionArticle } from './exact-revision-view';
import { SubjectPostArticle } from './subject-post-article';

type Props = { selection: AboutPlacement; title: string | undefined; children?: ReactNode };

export default function AboutArticle({ selection, title, children }: Props) {
  const { postId, revisionId, owner, language } = selection;
  const locale = getLocale();
  return (
    <ExactPostVisit identity={{ postId, revisionId }} locale={locale} pending={children} unavailable={children}>
      {(article) => {
        if (owner.kind === 'subject' && !article.page.revision.subjectIds.includes(owner.id)) return children ?? null;
        if (owner.kind !== 'realm' && title !== undefined) {
          const secondary = owner.kind === 'collection' || ('secondary' in selection && selection.secondary);
          const content = (
            <SubjectPostArticle
              {...article}
              language={language}
              headingLevel={secondary ? 3 : 2}
              placement={{
                kind: 'about',
                title: secondary ? article.page.thread.title || m.collection_about_post() : title,
              }}
            />
          );
          return secondary ? <DisclosureSection label={title}>{content}</DisclosureSection> : content;
        }
        return (
          <article data-slot="about-post" className="min-w-0 max-w-prose space-y-4 wrap-anywhere">
            <RevisionArticle {...article} language={language} />
            <div className="flex flex-wrap items-center gap-x-3">
              <a
                className="inline-flex ui-control text-sm text-primary underline-offset-4 underline focus-visible:outline-2 focus-visible:outline-ring"
                href={exactRevisionHref(article.identity, locale)}
              >
                {m.exact_revision_heading()}
              </a>
            </div>
          </article>
        );
      }}
    </ExactPostVisit>
  );
}
