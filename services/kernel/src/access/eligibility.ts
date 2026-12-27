import { accessOwnerWork, type AccessWorkAccounting, type AccessWorkProducer } from './work.ts';
import { accessEvidence } from './evidence.ts';
import { requireAccessDeadline } from './unavailable.ts';
import { within } from './deadline.ts';
import type { AccessClient, AccessContext, Actor, Resource } from '../request/access.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { PreparedAccessCheckInvocation } from '../request/access.ts';
import type { AccessWork } from './work.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import type { StandardQueryV1 } from 'reylo';

declare const resourceEligibility: unique symbol;
/** Server capability only; serialized input and structural copies carry no authority. */
export type ResourceEligibility = { readonly [resourceEligibility]: true };
export type ResourceIdentity = Readonly<Pick<Resource, 'route' | 'id'>>;
/** A fixed owner statement on the resource anchor. One row supplies the public
 * floor and owner data. No row vetoes the read, including any private grant. */
export type ReadEligibilityPoint = <Row>(
  text: string,
  values: readonly unknown[],
  projection?: 'identity',
) => Promise<Row | null>;
type PreparationClock = { databaseAt: string; observedAt: number };
type PrepareEligibilityPoint = <Input, Output>(
  client: AccessClient,
  query: StandardQueryV1<Input, Output, 'postgres'> & { readonly sql: string },
  input: NoInfer<Input>,
) => Promise<Output>;
export type ResourceEligibilityPrepareContext = Readonly<{
  actor: Actor;
  action: string;
  resource: ResourceIdentity;
  pool: AccessContext['pool'];
  deadline: number;
  time?: AuthoritativeTime;
  work?: AccessWorkAccounting;
  preparePoint?: PrepareEligibilityPoint;
}>;
export type ResourceEligibilityVerifyContext<E> = Readonly<{
  client: AccessClient;
  actor: Actor;
  action: string;
  resource: ResourceIdentity;
  evidence: E;
  /** Authoritative server/database T, supplied by the evaluator. */
  at: string;
  deadline: number;
  time?: AuthoritativeTime;
  work?: AccessWorkAccounting;
  readPoint?: ReadEligibilityPoint;
}>;
export type ResourceEligibilityOptions<E> = Readonly<{
  /** Opt in only when the same verifier can use the owner's single current point. */
  point?: boolean;
  /** Native owner declarations for these SAME callbacks, not an alternate evaluator. */
  work?: Readonly<{
    prepare: AccessWorkProducer<ResourceEligibilityPrepareContext, E>;
    verify: AccessWorkProducer<ResourceEligibilityVerifyContext<E>, boolean>;
  }>;
  resource: Resource;
  action: string;
  /** Trusted owning-module code; runs before resource checkout. Gather bounded,
   * separately anchored container/revision evidence here. Missing evidence denies.
   */
  prepare(context: ResourceEligibilityPrepareContext): Promise<E>;
  /** Revalidate current domain state, revisions and the bound container chain on
   * the supplied resource client at T, with no nested checkout or cross-anchor join.
   * False disables only the floor. Throw for unavailable required disclosure or a
   * hard domain restriction so the independent grant branch also fails closed.
   */
  verify(context: ResourceEligibilityVerifyContext<E>): Promise<boolean>;
}>;

type Binding = Readonly<{ actor: Actor; action: string; resource: Resource; deadline: number; point?: boolean }>;
export type PreparedEligibilityVerify = ((
  client: AccessClient,
  at: string,
  time?: AuthoritativeTime,
  work?: AccessWorkAccounting,
) => Promise<boolean>) & {
  bound?(input: PreparedAccessCheckInvocation): AccessWork | undefined;
  point?: (client: AccessClient, at: string, read: ReadEligibilityPoint) => Promise<boolean>;
  clock?: PreparationClock;
};
type Verify = PreparedEligibilityVerify;
type Capability = {
  resource: ResourceIdentity;
  action: string;
  point: boolean;
  prepare(context: ResourceEligibilityPrepareContext, work?: AccessWorkAccounting): Promise<Verify>;
};
const capabilities = new WeakMap<ResourceEligibility, Capability>();
const observations = new WeakMap<object, { token: ResourceEligibility; verify: Verify; deadline: number }>();

/** Generic anonymous-action domain capability, never an authorization boolean.
 * Snapshot identity/action and callbacks without executing domain code. Command
 * callbacks prove that action's current prerequisites (including verified captcha
 * when required), not public readability of its newly created private resource.
 * Authentication alone never supplies those prerequisites.
 */
export function createResourceAnonymousEligibility<E extends {}>(
  options: Omit<ResourceEligibilityOptions<E>, 'prepare'> & {
    prepare(context: ResourceEligibilityPrepareContext): Promise<E | null | undefined>;
  },
): ResourceEligibility;
export function createResourceAnonymousEligibility<E>(options: ResourceEligibilityOptions<E>): ResourceEligibility;
export function createResourceAnonymousEligibility<E>(options: ResourceEligibilityOptions<E>): ResourceEligibility {
  const { prepare, verify, work: producer } = options;
  const capability = Object.freeze({}) as ResourceEligibility;
  capabilities.set(
    capability,
    Object.freeze({
      resource: Object.freeze({ route: options.resource.route, id: options.resource.id }),
      action: options.action,
      point: options.point === true,
      async prepare(context: ResourceEligibilityPrepareContext, work?: AccessWorkAccounting) {
        const evidence = await accessEvidence(
          () =>
            accessOwnerWork(work, 'Content resource eligibility.prepare', producer?.prepare, context, () =>
              prepare(context),
            ),
          false,
          context.deadline,
        );
        if (evidence === null || evidence === undefined) throw new Error('Missing resource eligibility evidence');
        const inputFor = (
          client: AccessClient,
          at: string,
          time?: AuthoritativeTime,
          invocationWork?: AccessWorkAccounting,
        ) =>
          Object.freeze({
            actor: context.actor,
            action: context.action,
            resource: context.resource,
            deadline: context.deadline,
            client,
            at,
            evidence,
            ...(time ? { time } : {}),
            ...(invocationWork ? { work: invocationWork } : {}),
          });
        const preparedVerify: Verify = async (client, at, time, invocationWork) => {
          const input = inputFor(client, at, time, invocationWork);
          return (
            (await accessOwnerWork(work, 'Content resource eligibility.verify', producer?.verify, input, () =>
              verify(input),
            )) === true
          );
        };
        if (context.preparePoint && !work && !context.time) {
          preparedVerify.point = (client, at, readPoint) =>
            within(context.deadline, () =>
              accessEvidence(
                () => verify(Object.freeze({ ...inputFor(client, at), readPoint })),
                false,
                context.deadline,
              ),
            );
        }
        if (work && context.work === work && context.time && producer) {
          preparedVerify.bound = (input) => {
            if (input.work !== work || input.time !== context.time) return undefined;
            return producer.verify.bound(
              inputFor(input.client, authoritativeTimeValue(input.time), input.time, input.work),
            );
          };
        }
        return preparedVerify;
      },
    }),
  );
  return capability;
}

/** Public-read form of the same capability and evaluator. The owning reader must
 * prove CURRENT publication and revisions of the resource AND its container chain
 * at T. Catalogue admission and authorship provide no publication authority.
 */
export const createResourcePublicEligibility = createResourceAnonymousEligibility;

export class ResourceEligibilityUnavailableError extends Error {
  constructor() {
    super('Resource eligibility evaluation is unavailable');
    this.name = 'ResourceEligibilityUnavailableError';
  }
}

/** A factory alone is never permission proof. Direct evaluation without the
 * evaluator's prepared actor/resource/deadline and authoritative T is unavailable.
 */
export async function evaluateResourceEligibility(
  eligibility: ResourceEligibility,
  attempt?: {
    evidence: unknown;
    client: AccessClient;
    at: string;
    time?: AuthoritativeTime;
    work?: AccessWorkAccounting;
  },
): Promise<boolean> {
  if (!capabilities.has(eligibility)) return false;
  if (!attempt) throw new ResourceEligibilityUnavailableError();
  const facts =
    typeof attempt.evidence === 'object' && attempt.evidence !== null ? observations.get(attempt.evidence) : undefined;
  if (facts) requireAccessDeadline(facts.deadline);
  if (!facts || facts.token !== eligibility || !Number.isFinite(Date.parse(attempt.at))) return false;
  const result = await within(facts.deadline, () =>
    accessEvidence(() => facts.verify(attempt.client, attempt.at, attempt.time, attempt.work), false, facts.deadline),
  );
  requireAccessDeadline(facts.deadline);
  return result === true;
}

/** Prepare bounded owning-module evidence before resource checkout. Each check
 * binds the exact capability, actor, action, resource and deadline independently.
 * The returned verifier runs on EVERY attempt at the SQL formula's shared T.
 * Public readers must recheck publication and revisions for the resource and all
 * containers using O(H) anchored reads, where the owning route bounds H.
 * False leaves the independent grant/scope branch available. Missing evidence or
 * exceptions deny the whole check, including unavailable required disclosure.
 */
export async function prepareAnonymousEligibility(
  binding: Binding,
  context: AccessContext,
): Promise<Verify | undefined> {
  requireAccessDeadline(context.deadline);
  const token = binding.resource.eligibility;
  if (token === undefined) return undefined;
  const capability = capabilities.get(token);
  if (
    !capability ||
    capability.action !== binding.action ||
    capability.resource.route !== binding.resource.route ||
    capability.resource.id !== binding.resource.id
  )
    throw new Error('Invalid resource eligibility capability');
  const resource = Object.freeze({ route: binding.resource.route, id: binding.resource.id });
  let clock: PreparationClock | undefined;
  let dispatched = false;
  const preparePoint: PrepareEligibilityPoint = async (client, query, input) => {
    if (dispatched) throw new Error('Repeated eligibility preparation');
    dispatched = true;
    const observedAt = Date.now();
    const { rows } = await client.query<(string | null)[]>({
      text: `SELECT clock_timestamp()::text, owner_point.* FROM (${query.sql.trim().replace(/;$/, '')}) owner_point`,
      values: nativeQueryValues(query, input),
      rowMode: 'array',
      types: { getTypeParser: () => (value: string) => value },
    });
    if (rows.length > 1) throw new Error('Invalid eligibility preparation');
    const databaseAt = rows[0]?.[0];
    if (rows.length && !databaseAt) throw new Error('Missing eligibility preparation time');
    if (databaseAt) clock = { observedAt, databaseAt };
    return query['~standard'].query.decode(rows.map((row) => row.slice(1)));
  };
  const verify = await capability.prepare(
    Object.freeze({
      actor: binding.actor,
      action: binding.action,
      resource,
      pool: context.pool,
      deadline: binding.deadline,
      ...(binding.point && capability.point && { preparePoint }),
      ...(context.time ? { time: context.time } : {}),
      ...(context.work ? { work: context.work } : {}),
    }),
    context.work,
  );
  const evidence = Object.freeze({});
  observations.set(evidence, { token, verify, deadline: binding.deadline });
  const result: Verify = (client, at, time, work) =>
    evaluateResourceEligibility(token, {
      evidence,
      client,
      at,
      ...(time ? { time } : {}),
      ...(work ? { work } : {}),
    });
  if (verify.bound) result.bound = verify.bound;
  if (verify.point && clock) {
    result.point = verify.point;
    result.clock = clock;
  }
  return result;
}
