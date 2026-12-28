import { useMemo } from 'react';
import { CandidateReview } from '../../../subject/candidate-review';
import { subjectHref } from '../../../subject/subject-href';
import { contextReviewReturn, reviewedField } from '../../../features/catalogue/context-curation-view';
import { contextFixture, type ContextScenario } from '../../../kernel/fake/context-curation';
import { SubjectFrame, subjectFrame } from '../../../features/pages/subject-frame';
import { subjectTabs } from '../../../features/pages/views';
import { viewTabLabels } from '../../../features/pages/route-support';
import type { SubjectPageData } from '../../../features/pages/subject';
import recording from '../../../kernel/recorded/subject-page.json';
import { getLocale } from '../../../paraglide/runtime';
import { m } from '../../../paraglide/messages.js';

export function ContextCurationStory({
  scenario = 'inherited',
  realm,
  chooseField = false,
}: {
  scenario?: ContextScenario;
  realm?: string;
  chooseField?: boolean;
}) {
  const locale = getLocale();
  const fixture = useMemo(() => contextFixture(scenario, locale), [scenario, locale]);
  const page = recording as unknown as SubjectPageData;
  const frame = subjectFrame(page, locale);
  const slug = frame && subjectHref({ id: frame.id, label: frame.title.text }, locale).params.slug;
  return (
    <article className="mx-auto w-full max-w-4xl space-y-5">
      {frame && (
        <SubjectFrame
          frame={frame}
          realm={realm}
          context={fixture.context.id}
          locale={locale}
          unlabelled={m.subject_value_unlabelled()}
          tabs={subjectTabs(page)}
          tabLabels={viewTabLabels()}
          view="overview"
        />
      )}
      <h1 className="text-2xl font-semibold">{m.context_title()}</h1>
      <CandidateReview
        key={`${scenario}:${locale}`}
        id={fixture.id}
        context={fixture.context.id}
        initialProperty={chooseField ? undefined : fixture.property}
        locale={locale}
        {...contextReviewReturn({ id: fixture.id, slug, realm, context: fixture.context.id, locale })}
        transport={{
          ...fixture.transport,
          read: async (...args) => reviewedField(await fixture.transport.read(...args), args[0]),
        }}
      />
    </article>
  );
}
