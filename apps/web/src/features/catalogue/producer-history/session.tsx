import { candidateSession, useCandidateReading } from '../../pages/candidate-reading-application';
import { editorRequest } from '../editor-request';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useSession } from '../../../session/query';
import { csrfHeaders } from '../../../threads/composer';
import { m } from '../../../paraglide/messages.js';
import { candidateContext } from '../../pages/visit-host-port';
import { relationTargetSearch } from '../relation-editor-search';
import { readSubjectRelationEditor, proposeSubjectRelation, confirmSubjectRelation } from '../relation-editor-actions';
import { readSubjectProducerHistory } from './actions';
import { ProducerHistoryAdmission } from '../../pages/producer-history-reading/admission';
import { ProducerHistoryPage } from '../../pages/producer-history';
import { catalogueEntries } from '../catalogue-entry';
import { subjectHref } from '../../../subject/subject-href';
import { withProducerHistoryReturn } from './visit';

export const ProducerHistorySession = candidateSession(ProducerHistorySessionLive);

const historyPage = 'mx-auto w-full min-w-0 max-w-3xl space-y-4 px-4 py-6 leading-7 [overflow-wrap:anywhere] sm:px-6';
const returnControl =
  'inline-flex min-h-11 max-w-full items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring';
const destination = buttonVariants({
  variant: 'outline',
  className: 'h-auto min-h-11 max-w-full whitespace-normal text-start [overflow-wrap:anywhere]',
});

export function ProducerHistoryOriginChoice({
  id,
  locale,
  returnTo,
}: {
  id: string;
  locale: string;
  returnTo?: string | undefined;
}) {
  const overview = subjectHref({ id, label: '' }, locale).href;
  const global = catalogueEntries.producerHistory({ id, locale });
  const globalHref = returnTo ? withProducerHistoryReturn(global.href, returnTo, { id, locale }) : global.href;
  if (!globalHref) throw new Error('Expected the admitted Organization return to fit a Global producer visit');
  return (
    <section className={historyPage} aria-label={m.producer_history_title()}>
      <h1 className="text-2xl font-semibold tracking-tight">{m.producer_history_title()}</h1>
      <p role="status">{m.producer_history_context_unavailable()}</p>
      <p className="text-sm leading-6 text-muted-foreground">{m.producer_history_global_notice()}</p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <a className={returnControl} href={returnTo ?? overview}>
          {m.producer_history_back()}
        </a>
        <a className={destination} href={globalHref}>
          {m.producer_history_global_visit()}
        </a>
      </div>
    </section>
  );
}

function ProducerHistorySessionLive({
  id,
  locale,
  context,
  realm,
  via,
  returnAfterSignIn,
}: {
  id: string;
  locale: string;
  context?: string | undefined;
  realm?: string | undefined;
  via?: string | undefined;
  returnAfterSignIn?: string;
}) {
  const editorWork = useCandidateReading({
    candidate: 'producer-history-transport',
    locale,
    address: [id, context, realm, via],
  });
  const client = useQueryClient();
  const observed = useSession();
  const { state } = observed;
  const search = useCallback(
    (text: string, signal: AbortSignal) => relationTargetSearch(text, signal, locale),
    [locale],
  );
  if (realm || (context && context !== candidateContext))
    return <ProducerHistoryOriginChoice id={id} locale={locale} returnTo={via} />;
  if (state !== 'signed-in')
    return (
      <article className={historyPage}>
        <h1 className="text-2xl font-semibold tracking-tight">{m.producer_history_title()}</h1>
        <p role="status">
          {state === 'signed-out'
            ? m.relation_sign_in()
            : state === 'unavailable'
              ? m.catalogue_create_unavailable()
              : m.candidate_loading()}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <a className={returnControl} href={via ?? subjectHref({ id, label: '' }, locale).href}>
            {m.producer_history_back()}
          </a>
          {state === 'signed-out' && returnAfterSignIn && (
            <a className={destination} href={`/auth/sign-in?return_to=${encodeURIComponent(returnAfterSignIn)}`}>
              {m.account_sign_in()}
            </a>
          )}
          {state === 'unavailable' && (
            <Button variant="outline" onClick={() => void client.invalidateQueries({ queryKey: ['session'] })}>
              {m.erasure_retry_session()}
            </Button>
          )}
        </div>
      </article>
    );
  return (
    <ProducerHistoryAdmission observed={observed} address={`${id}:${locale}`} locale={locale}>
      <ProducerHistoryPage
        id={id}
        locale={locale}
        returnTo={via}
        search={search}
        transport={{
          read: (stream, cursor, session) =>
            readSubjectProducerHistory({
              data: editorRequest({ id, stream, cursor, session }, editorWork),
              headers: csrfHeaders(),
            }),
          relation: (holder) => ({
            read: (slot, cursor, session) =>
              readSubjectRelationEditor({
                data: editorRequest({ id: holder, slot, cursor, session }, editorWork),
                headers: csrfHeaders(),
              }),
            propose: (data) =>
              proposeSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
            confirm: (data) =>
              confirmSubjectRelation({ data: editorRequest(data, editorWork), headers: csrfHeaders() }),
          }),
        }}
      />
    </ProducerHistoryAdmission>
  );
}
