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
        if (owner.kind === 'subject') {
          if (!article.page.revision.subjectIds.includes(owner.id)) return children ?? null;
          if (title !== undefined)
            return (
              <SubjectPostArticle
                {...article}
                language={language}
                headingLevel={2}
                placement={{ kind: 'about', title }}
              />
            );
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
