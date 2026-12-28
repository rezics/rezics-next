import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useSyncExternalStore } from 'react';
import { candidateSession, useCandidateWork } from '../../subject/candidate-lifetime';
import { directoryScopeFor } from '../contexts/directory-return';
import { ContextAdmissions } from '../contexts/lifetime';
import { ContextSubjectReturn } from '../contexts/subject-return';
import { EditorialContextSession } from './editorial-context-session';
import { CandidateReview } from '../../subject/candidate-review';
import type { CandidateSlot } from '../../subject/candidates';
import { contextReviewReturn, reviewedField } from './context-curation-view';
import { csrfHeaders } from '../../session/browser-state';
import { readSubjectContext, confirmSubjectContext } from './context-curation-actions';

function ManagedContextReturn({ id, context, locale }: { id: string; context: string; locale: string }) {
  const work = useCandidateWork(JSON.stringify([id, context, locale]));
  const client = useQueryClient();
  const admissions = useMemo(() => new ContextAdmissions(client), [client]);
  const admission = useSyncExternalStore(admissions.subscribe, admissions.snapshot, () => null);
  if (!admission || admission.reader !== work.reader || !work.live()) return null;
  return (
    <ContextSubjectReturn
      scope={directoryScopeFor(admission)}
      locale={locale}
      context={context}
      subject={id}
      live={() => work.live() && admissions.current(admission)}
    />
  );
}

function ContextCurationSessionLive({
  id,
  slug,
  realm,
  context,
  property,
  slot,
  locale,
  createHref,
}: {
  id: string;
  slug?: string | undefined;
  realm?: string | undefined;
  context: string;
  property?: string | undefined;
  slot?: CandidateSlot | undefined;
  locale: string;
  createHref?: string;
}) {
  return (
    <EditorialContextSession id={context} locale={locale} {...(createHref ? { createHref } : {})}>
      {(activeId) => (
        <>
          {activeId === context && slug && !realm && property === undefined && !slot && (
            <ManagedContextReturn id={id} context={context} locale={locale} />
          )}
          <CandidateReview
            id={id}
            locale={locale}
            context={context}
            initialProperty={property}
            slot={slot}
            {...contextReviewReturn({ id, slug, realm, context, locale })}
            transport={{
              read: (property, cursor, session, work) =>
                !work?.live()
                  ? Promise.resolve({ ok: false, reason: 'denied' })
                  : readSubjectContext({
                      data: { id, context, property, slot, cursor, session, expectedReader: work.reader },
                      headers: csrfHeaders(),
                    }).then((read) => reviewedField(read, property)),
              confirm: (command, work) =>
                !work?.live()
                  ? Promise.resolve({ ok: false, reason: 'denied' })
                  : confirmSubjectContext({ data: command, headers: csrfHeaders() }),
            }}
          />
        </>
      )}
    </EditorialContextSession>
  );
}

export const ContextCurationSession = candidateSession(ContextCurationSessionLive);
