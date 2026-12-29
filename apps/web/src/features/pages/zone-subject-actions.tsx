import { literaryReaderType, type View } from '@rezics/composition';
import type { ReactElement } from 'react';
import type { VerificationConfig } from '../../report/contract/contribution-actions';
import type { useSession } from '../../session/query';
import type { SubjectReactions } from './subject-reactions';
import { SubjectHeaderActions, SubjectMoreActions } from './subject-reactions-view';
import { useSubjectReactionReader } from './subject-reaction-reader';

type ZoneActions = { id: string; canonicalHref: string } & (
  | { library?: undefined; verification: VerificationConfig | undefined }
  | { library: ReactElement; verification: VerificationConfig; panelTarget: string; locale: string; returnTo: string }
);

/** The Zone payload supplies counts. Only the current reader's own observation can select a reaction. */
export function useZoneSubjectActions(input: {
  subjectId: string;
  locale: string;
  view: View;
  session: ReturnType<typeof useSession>;
  subjectType: string | undefined;
  counts: SubjectReactions['counts'] | undefined;
}) {
  const { subjectId, locale, view, session, subjectType, counts } = input;
  const observation = useSubjectReactionReader({
    subjectId,
    locale,
    view,
    session,
    enabled: Boolean(subjectId && view === 'overview' && !literaryReaderType(subjectType ?? '')),
  });
  const signedIn = session.state === 'signed-in';
  const selected =
    view === 'overview' &&
    observation.reader &&
    observation.ready &&
    observation.ownReaction?.reader === observation.reader
      ? observation.ownReaction
      : undefined;
  const reactions = counts
    ? { counts, value: selected ? selected.value : null, ...(selected ? { reader: selected.reader } : {}) }
    : null;

  return (target: ZoneActions) => {
    const { id, canonicalHref } = target;
    if (!target.library)
      return <SubjectMoreActions id={id} canonicalHref={canonicalHref} verification={target.verification} />;
    return (
      <SubjectHeaderActions
        panelTarget={target.panelTarget}
        id={id}
        canonicalHref={canonicalHref}
        locale={target.locale}
        reactions={reactions}
        signedIn={signedIn}
        personalReady={!signedIn || selected !== undefined}
        reactionOrigin={observation.origin}
        reactionRecovery={{
          failed: observation.recoveryFailed,
          pending: observation.recoveryPending,
          retry: observation.retryOwnReaction,
        }}
        returnTo={target.returnTo}
        verification={target.verification}
      >
        {target.library}
      </SubjectHeaderActions>
    );
  };
}
