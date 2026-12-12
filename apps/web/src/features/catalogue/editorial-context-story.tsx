import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { ContextReturnLink } from '../contexts/return-link';
import { editorialSubjectLinks } from './editorial-context-navigation';
import { EditorialContextWorkspace } from './editorial-context-view';
import { editorialContextFixture, type EditorialScenario } from '../../kernel/fake/editorial-context';
import { CandidateReview } from '../../subject/candidate-review';
import { subjectHref } from '../../subject/subject-href';
import { getLocale } from '../../paraglide/runtime';
import { m } from '../../paraglide/messages.js';
import { AppShell } from '../../shell/shell';
import { PageHeading } from '../../shell/page-heading';
import { PatternStory } from '../../stories/page';

export function EditorialContextStory({
  scenario = 'ready',
  embedded = false,
}: {
  scenario?: EditorialScenario;
  embedded?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => editorialContextFixture(scenario, locale), [scenario, locale]);
  const create = ['create', 'invalid', 'conflict', 'uncertain'].includes(scenario);
  const subject = fixture.review.id;
  const label = pickText(fixture.review.publicRead.subject.labels, locale).text;
  const { slug } = subjectHref({ id: subject, label }, locale).params;
  const path = `/contexts/${create ? 'new' : fixture.id}?${new URLSearchParams({ subject, slug })}`;
  return (
    <PatternStory path={path} visitor="Signed In">
      <AppShell>
        <article className="mx-auto w-full max-w-4xl space-y-8">
          <ContextReturnLink locale={locale} subject={subject} slug={slug} />
          <PageHeading>{create ? m.editorial_create() : m.editorial_title()}</PageHeading>
          <EditorialContextWorkspace
            key={`${scenario}:${locale}`}
            locale={locale}
            transport={fixture.transport}
            {...(!create ? { id: fixture.id } : {})}
            {...editorialSubjectLinks(locale, subject, slug)}
          >
            {embedded && !create && scenario !== 'global'
              ? (context) => (
                  <CandidateReview
                    id={fixture.review.id}
                    context={context}
                    locale={locale}
                    initialProperty={fixture.review.property}
                    transport={fixture.review.transport}
                  />
                )
              : undefined}
          </EditorialContextWorkspace>
        </article>
      </AppShell>
    </PatternStory>
  );
}
