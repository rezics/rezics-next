import { sameLibraryProfilePin } from './profile-pin.ts';
import { chooseLabel, type Release } from '@rezics/definitions';
import { AccessUnavailableError, requireAccessDeadline } from '../access/unavailable.ts';
import type { AuthoritativeTime } from '../command/command.ts';
import { withBoundedReadConnection } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { DefinitionInputError, readRelease } from '../semantic/definitions.ts';
import type {
  ProgressInputRules,
  ProgressMeasurePresentation,
  ProgressPresentation,
  ProgressSession,
} from './progress-model.ts';
import {
  compatibleProgressUnits,
  nativeProgressUnit,
  resolveLibraryProfilePin,
  type LibraryProfilePin,
  type LibraryProgressUnitDescriptor,
} from './profile.ts';
import {
  readLibraryProfileAnchor,
  readLibraryProfileSourceObservation,
  sameLibraryProfileAnchor,
  type LibraryProfileSource,
  type LibraryProfileSourceDependencies,
} from './profile-source.ts';
import {
  consumeSessionWork,
  sessionReleaseWork,
  sessionSourceWork,
  sessionPresentationWork,
} from './session-operation-bounds.ts';

type Fact = { session: ProgressSession; pin: LibraryProfilePin | null };
type Snapshot = { digest: string; release: Release } | null;

/** Same descriptor fields used by native parseRecord/parseSessionCreate, without another parser. */
export function progressInputRules(unit: LibraryProgressUnitDescriptor): ProgressInputRules {
  return {
    ...(unit.minimum === undefined ? {} : { min: unit.minimum }),
    ...(unit.maximum === undefined ? {} : { max: unit.maximum }),
    step: unit.precision === undefined ? 'any' : String(10 ** -unit.precision),
    total: unit.totalPolicy ?? 'optional',
  };
}

/** Exact accepted meaning and independently observed current admission; values never enter this projection. */
export function presentProgressSession(
  fact: { session: Pick<ProgressSession, 'unit' | 'mode'>; pin: LibraryProfilePin | null },
  snapshot: Snapshot,
  source: LibraryProfileSource,
  languages: readonly string[] = [],
): ProgressPresentation {
  const base = { structure: 'unverified', recording: { state: 'unavailable' } } as const;
  if (!fact.pin) return { ...base, meaning: 'unknown' };
  const profile = snapshot && resolveLibraryProfilePin(snapshot, fact.pin);
  if (!profile) return { ...base, meaning: 'unavailable' };
  const original = nativeProgressUnit(profile, fact.session);
  const current = source?.kind === 'supported' ? nativeProgressUnit(source.profile, fact.session) : null;
  const recording: ProgressPresentation['recording'] =
    source === null
      ? { state: 'unavailable' }
      : original && current && compatibleProgressUnits(original, current)
        ? { state: 'supported', inputRules: progressInputRules(current) }
        : { state: 'unsupported' };
  if (!original) return { ...base, meaning: 'unknown', recording };
  return presentAcceptedUnit(original, languages, recording);
}

/** The accepted descriptor requires an English label. Keep any count forms in the selected label's language. */
export function presentAcceptedUnit(
  original: LibraryProgressUnitDescriptor,
  languages: readonly string[],
  recording: ProgressPresentation['recording'] = { state: 'unavailable' },
): ProgressPresentation {
  const label = chooseLabel(original.labels, languages)!;
  const forms = original.countForms?.[label.language as keyof typeof original.labels];
  return {
    meaning: 'known',
    unitLabel: label.value,
    unitLabelLanguage: label.language,
    ...(forms === undefined ? {} : { unitCountForms: { ...forms } }),
    ...(original.dimension === undefined ? {} : { dimension: original.dimension }),
    structure: 'unverified',
    recording,
  };
}

/** One detail, one exact release, one current profile; all owning/foreign snapshots are released between reads. */
export async function prepareProgressPresentation(
  deps: LibraryProfileSourceDependencies,
  fact: Fact,
  languages: readonly string[] = [],
) {
  requireAccessDeadline(deps.deadline);
  const { session, pin } = fact;
  let snapshot: Snapshot = null;
  if (pin) {
    const release = await consumeSessionWork('presentation-release', sessionReleaseWork(pin.releaseDigest), () =>
      withBoundedReadConnection(
        deps.pool,
        deps.deadline,
        async (client) => {
          try {
            return await readRelease(client, pin.releaseDigest, { composed: false });
          } catch (error) {
            // Malformed retained meaning is unavailable; native failures still fail the detail.
            if (error instanceof DefinitionInputError) return null;
            throw error;
          }
        },
        {
          deadlineError: () => new AccessUnavailableError('deadline'),
          isUncertainSettledQueryError: () => true,
        },
      ),
    );
    if (release) snapshot = { digest: pin.releaseDigest, release };
  }
  const observed = await consumeSessionWork('presentation-source', sessionSourceWork(session.subjectId, true), () =>
    readLibraryProfileSourceObservation(deps, session.subjectId),
  );
  const source = observed?.source ?? null;
  const anchor = observed?.anchor ?? null;
  let version: Awaited<ReturnType<typeof readLibraryProfileAnchor>> = null;
  if (session.versionSubjectId !== null) {
    if (session.versionSubjectId === session.subjectId) version = anchor;
    else {
      version = await consumeSessionWork(
        'presentation-version',
        sessionSourceWork(session.versionSubjectId, false),
        () => readLibraryProfileAnchor(deps, session.versionSubjectId!),
      );
    }
  }
  requireAccessDeadline(deps.deadline);
  return consumeSessionWork(
    'presentation-values',
    sessionPresentationWork(session.measures?.length ?? 1),
    async () => ({
      presentation: presentProgressSession(fact, snapshot, source, languages),
      measurePresentations: (session.measures ?? []).map((measure): ProgressMeasurePresentation => ({
        unit: measure.unit,
        presentation: presentProgressSession(
          { ...fact, session: { mode: session.mode, unit: measure.unit } },
          snapshot,
          source,
          languages,
        ),
      })),
      disclosure: { subject: source !== null, versionSubject: version !== null },
      async verify(at: AuthoritativeTime) {
        requireAccessDeadline(deps.deadline);
        const current = { ...deps, at };
        if (anchor) {
          const final = await consumeSessionWork(
            'presentation-source-final',
            sessionSourceWork(session.subjectId, true),
            () => readLibraryProfileSourceObservation(current, session.subjectId),
          );
          if (
            !final ||
            !sameLibraryProfileAnchor(anchor, final.anchor) ||
            source?.kind !== final.source.kind ||
            (source.kind === 'supported' &&
              final.source.kind === 'supported' &&
              !sameLibraryProfilePin(source.pin, final.source.pin))
          )
            throw new ProblemError('semantic_not_ready');
        }
        if (
          version &&
          session.versionSubjectId !== session.subjectId &&
          !sameLibraryProfileAnchor(
            version,
            await consumeSessionWork(
              'presentation-version-final',
              sessionSourceWork(session.versionSubjectId!, false),
              () => readLibraryProfileAnchor(current, session.versionSubjectId!),
            ),
          )
        )
          throw new ProblemError('semantic_not_ready');
        requireAccessDeadline(deps.deadline);
      },
    }),
  );
}
