import { useState } from 'react';
import { ContinueSection } from '../../../library/continue/continue';
import { continueProgress } from '../../../library/continue/continue-read';
import type { ContinueEntry, ContinueView } from '../../../library/continue/continue-source';
import { LibraryNavigation } from '../../../library/workspace/library-nav';
import { LibraryWorkspace, LibraryWorkspaceBody } from '../../../library/workspace/panes';
import { LibrarySections } from '../../../library/workspace/sections';
import { PageHeading } from '../../../shell/page-heading';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { recordedContinueSessions } from '../../../kernel/fake/library-continue';

/** Recorded Continue entries for the Shelf and the standalone Continue region. */
export const shelfExamples: ContinueEntry[] = recordedContinueSessions('en')
  .slice(0, 4)
  .map((session) => ({
    subjectId: session.subjectId,
    label: session.subject.label.value,
    language: session.subject.label.language,
    summary: session.subject,
    progress: continueProgress(session),
  }));
export const continueExamples = shelfExamples.slice(0, 2);

export function ContinueExample({ state, navigation = false }: { state: ContinueView; navigation?: boolean }) {
  const [current, setCurrent] = useState(state);
  const locale = getLocale();
  const sessions = recordedContinueSessions(locale);
  const localized =
    current.state === 'loaded'
      ? {
          ...current,
          entries: current.entries.map((entry) => {
            const progress = entry.progress;
            const session = sessions.find(
              (session) =>
                session.id === progress?.sessionId && session.mode === progress.mode && session.unit === progress.unit,
            );
            if (!session || !progress) return entry;
            return {
              ...entry,
              progress: continueProgress({
                ...progress,
                id: progress.sessionId,
                ...(session.unitLabel === undefined ? {} : { unitLabel: session.unitLabel }),
                ...(session.unitLabelLanguage === undefined ? {} : { unitLabelLanguage: session.unitLabelLanguage }),
                ...(session.unitCountForms === undefined ? {} : { unitCountForms: session.unitCountForms }),
                ...(session.dimension === undefined ? {} : { dimension: session.dimension }),
              }),
            };
          }),
        }
      : current;
  const region = (
    <ContinueSection
      destination={navigation}
      state={localized}
      locale={locale}
      onRetry={() => setCurrent({ state: 'loaded', entries: continueExamples, next: null })}
    />
  );
  if (!navigation) return <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-8">{region}</div>;
  return (
    <LibraryWorkspace>
      <div className="mx-auto w-full min-w-0 max-w-6xl space-y-5">
        <header className="flex min-w-0 items-center gap-2 border-b">
          <LibraryNavigation
            besideTitle
            current="continue"
            pins={{ state: 'closed' }}
            collections={[]}
            locale={locale}
          />
          <LibrarySections active="shelf" locale={locale} />
        </header>
        <LibraryWorkspaceBody>
          <PageHeading>{m.library_continue()}</PageHeading>
          {region}
        </LibraryWorkspaceBody>
      </div>
    </LibraryWorkspace>
  );
}
