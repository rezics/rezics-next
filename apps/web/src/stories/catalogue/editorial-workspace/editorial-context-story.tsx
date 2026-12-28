import { useMemo } from 'react';
import { pickText } from '@rezics/composition';
import { ContextReturnLink } from '../../../features/contexts/return-link';
import { editorialSubjectLinks } from '../../../features/catalogue/editorial-context-navigation';
import { EditorialContextWorkspace } from '../../../features/catalogue/editorial-context-view';
import { policyFixture } from '../../../kernel/fake/context-policies';
import { editorialContextFixture, type EditorialScenario } from '../../../kernel/fake/editorial-context';
import { CandidateReview } from '../../../subject/candidate-review';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime';
import { SubjectFrame } from '../../../features/pages/subject-frame';
import { viewTabLabels } from '../../../features/pages/route-support';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

export function EditorialContextStory({
  scenario = 'ready',
  embedded = false,
}: {
  scenario?: EditorialScenario;
  embedded?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => {
    const sample = editorialContextFixture(scenario, locale);
    if (scenario === 'create') {
      const policies = policyFixture({ 'schema:url': 'suppress' });
      sample.transport.settings = {
        choices: async () => policies,
        captured: async (digest) => (digest === policies.snapshot.digest ? policies : { kind: 'unavailable' }),
      };
    }
    return sample;
  }, [scenario, locale]);
  const create = ['create', 'invalid', 'conflict', 'uncertain'].includes(scenario);
  const subject = fixture.review.id;
  const label = pickText(fixture.review.publicRead.subject.labels, locale).text;
  const { slug } = subjectHref({ id: subject, label }, locale).params;
  const reviewing = embedded && !create && scenario !== 'global';
  const links = editorialSubjectLinks(locale, subject, slug);
  const path = reviewing
    ? `/subjects/${subject}/${slug}/context-review?context=${fixture.id}`
    : `/contexts/${create ? 'new' : fixture.id}?${new URLSearchParams({ subject, slug })}`;
  return (
    <PatternStory path={path} visitor="Signed In">
      <AppShell>
        <article className="mx-auto w-full max-w-4xl space-y-3">
          {reviewing ? (
            <>
              <SubjectFrame
                frame={{
                  id: subject,
                  type: fixture.review.publicRead.subject.type,
                  title: { text: label },
                  summary: null,
                }}
                locale={locale}
                context={fixture.id}
                tabs={[]}
                tabLabels={viewTabLabels()}
                view="overview"
                unlabelled={m.subject_value_unlabelled()}
              />
              <h1 className="text-2xl font-semibold">{m.context_title()}</h1>
            </>
          ) : (
            <ContextReturnLink locale={locale} subject={subject} slug={slug} />
          )}
          <EditorialContextWorkspace
            standalone={!reviewing}
            key={`${scenario}:${locale}`}
            locale={locale}
            transport={fixture.transport}
            {...(!create ? { id: fixture.id } : {})}
            {...(reviewing ? (links.createHref ? { createHref: links.createHref } : {}) : links)}
          >
            {reviewing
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
