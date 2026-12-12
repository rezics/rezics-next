import { useSyncExternalStore } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import type { Locale } from '../paraglide/runtime.js';
import { useAuthoringDeparture } from '../threads/authoring-departure';
import type { HostedSourceConsentVisit } from './hosted-source-consent';
import { workbenchCopy } from './workbench-copy';

const noCommand = () => false;
const noSubscription = () => () => {};

/** A lookup may be abandoned. Leaving a write also discards the ability to retry that exact command. */
export function usePointDeparture(
  consent: HostedSourceConsentVisit | null,
  locale: Locale,
  publishing: () => boolean = noCommand,
) {
  const hasCommand = consent?.hasPendingCommand ?? noCommand;
  const permissionPending = useSyncExternalStore(consent?.subscribe ?? noSubscription, hasCommand, noCommand);
  const pending = () => hasCommand() || publishing();
  const { requestNavigation } = useAuthoringDeparture(
    pending,
    pending,
    'book-point',
    undefined,
    undefined,
    undefined,
    workbenchCopy[locale].departure,
    (location) => JSON.stringify([location.pathname, location.search]),
  );
  return { permissionPending, requestNavigation };
}

/** The surrounding review owns the saved body and exact tuple. Receipts and command keys stay private. */
export function HostedSourceConsentView({
  visit,
  bookTitle,
  locale,
  disabled = false,
}: {
  visit: HostedSourceConsentVisit;
  bookTitle: string;
  locale: Locale;
  disabled?: boolean;
}) {
  const state = useSyncExternalStore(visit.subscribe, visit.snapshot, visit.snapshot);
  const options = { locale };
  if (state.kind !== 'active') return null;
  const reading = state.operation === 'lookup' || state.operation === 'recheck';
  const busy = state.phase === 'working';
  const unknown = state.phase === 'uncertain';
  return (
    <section className="studio-stack" aria-label={m.studio_source_consent_heading({}, options)} aria-busy={busy}>
      <h3>{m.studio_source_consent_heading({}, options)}</h3>
      <p className="break-words">{m.studio_source_consent_book({ title: bookTitle }, options)}</p>
      <p>{m.studio_source_consent_scope({}, options)}</p>
      <p className="studio-help">{m.studio_source_consent_public({}, options)}</p>
      <p className="studio-help">{m.studio_source_consent_independent({}, options)}</p>
      <div aria-live="polite" aria-atomic="true">
        {state.phase === 'unknown' ? <p role="status">{m.studio_source_consent_unknown({}, options)}</p> : null}
        {busy ? (
          <p role="status">
            {reading
              ? m.arc_point_consent_checking({}, options)
              : state.operation === 'revoke'
                ? m.studio_source_consent_revoking({}, options)
                : m.studio_source_consent_issuing({}, options)}
          </p>
        ) : null}
        {state.phase === 'none' ? <p role="status">{m.arc_point_consent_none({}, options)}</p> : null}
        {state.phase === 'issued' ? (
          <p role="status">
            {reading
              ? m.arc_point_consent_existing({}, options)
              : m.studio_source_consent_issued({}, options)}
          </p>
        ) : null}
        {state.phase === 'revoked' ? <p role="status">{m.studio_source_consent_revoked({}, options)}</p> : null}
        {unknown ? (
          <p role="alert">
            {state.operation === 'revoke'
              ? m.studio_source_consent_revoke_uncertain({}, options)
              : m.studio_source_consent_issue_uncertain({}, options)}
          </p>
        ) : null}
        {state.phase === 'denied' ? <p role="alert">{m.studio_source_consent_denied({}, options)}</p> : null}
        {state.phase === 'failed' ? (
          <p role="alert">
            {state.failure === 'stale'
              ? m.studio_source_consent_stale({}, options)
              : reading || state.failure === 'unavailable'
                ? m.studio_source_consent_unavailable({}, options)
                : m.studio_source_consent_failed({}, options)}
          </p>
        ) : null}
      </div>
      <div className="studio-action-row">
        {visit.canLookup && !unknown ? (
          <Button className="ui-control" type="button" variant="outline" disabled={disabled || busy} onClick={() => void visit.lookup()}>
            {m.arc_point_consent_check({}, options)}
          </Button>
        ) : null}
        {unknown ? (
          <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={() => void visit.replay()}>
            {m.studio_source_consent_replay({}, options)}
          </Button>
        ) : (
          <Button className="ui-control" type="button" variant="outline" disabled={disabled || busy} onClick={() => void visit.issue()}>
            {state.phase === 'issued'
              ? m.arc_point_renew_consent({}, options)
              : m.studio_source_consent_issue({}, options)}
          </Button>
        )}
        {state.phase === 'issued' ? (
          <Button className="ui-control" type="button" variant="outline" disabled={disabled} onClick={() => void visit.revoke()}>
            {m.studio_source_consent_revoke({}, options)}
          </Button>
        ) : null}
      </div>
      {state.phase === 'issued' ? (
        <p className="studio-help">{m.studio_source_consent_revoke_help({}, options)}</p>
      ) : null}
    </section>
  );
}
