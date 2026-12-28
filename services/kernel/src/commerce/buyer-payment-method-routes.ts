import { memoizedValue } from '../memoized.ts';
import { t } from 'elysia';
import type { Pool } from 'pg';
import { authorizeExposureGroup, PlatformClosedError } from '../access/gates/admission.ts';
import { PAYMENT_METHODS_GATE } from '../access/gates/catalogue.ts';
import { authoritativeTimeValue, type CommandAuthorization } from '../command/command.ts';
import type { createApp } from '../http/route-metadata.ts';
import { ProblemError, problemSchema } from '../http/problem.ts';
import { IDEMPOTENCY_HEADER, idempotencyKeyOf } from '../http/request.ts';
import { AuthenticationError, type Access, type AccessCheck, type Actor } from '../request/access.ts';
import { routeOf } from '../route/route.ts';
import type { SessionComponent } from '../tokens/session.ts';
import { createBuyerPaymentMethods, type BuyerPaymentMethodContext } from './buyer-payment-methods.ts';
import type { StripePaymentProfilePort } from './payment-profile-provider.ts';

export type BuyerPaymentMethodsRail = Readonly<{
  provider: StripePaymentProfilePort;
  providerNamespace: string;
  publishableKey: string;
}>;

const listAction = 'payment_method:list';
const manageAction = 'payment_method:manage';
const object = { additionalProperties: false } as const;
const identifier = t.String();
const idParams = t.Object({ id: identifier }, object);
const emptyBody = t.Object({}, object);
const handoff = t.Object(
  {
    id: identifier,
    state: t.Union([
      t.Literal('pending'),
      t.Literal('succeeded'),
      t.Literal('canceled'),
      t.Literal('recovery_required'),
    ]),
    clientSecret: t.Union([t.String(), t.Null()]),
    publishableKey: t.Union([t.String(), t.Null()]),
  },
  object,
);
const list = t.Object(
  {
    methods: t.Array(
      t.Union([
        t.Object(
          {
            id: identifier,
            state: t.Literal('ready'),
            brand: t.String(),
            last4: t.String(),
            expiryMonth: t.Integer(),
            expiryYear: t.Integer(),
          },
          object,
        ),
        t.Object(
          {
            id: identifier,
            state: t.Literal('removing'),
            brand: t.Null(),
            last4: t.Null(),
            expiryMonth: t.Null(),
            expiryYear: t.Null(),
          },
          object,
        ),
      ]),
    ),
    setup: t.Union([
      t.Null(),
      t.Object({ id: identifier, state: t.Union([t.Literal('pending'), t.Literal('recovery_required')]) }, object),
    ]),
  },
  object,
);
const removal = t.Object({ id: identifier, state: t.Literal('removed') }, object);
function paymentProblems() {
  return memoizedValue(paymentProblems, () => ({
    400: problemSchema('invalid_request'),
    401: problemSchema('authentication_required', 'invalid_credentials'),
    403: problemSchema('forbidden', 'platform_closed'),
    404: problemSchema('not_found'),
    409: problemSchema('conflict'),
    422: problemSchema('idempotency_conflict'),
    503: problemSchema(
      'dependency_unavailable',
      'deadline_exceeded',
      'overloaded',
      'partition_unavailable',
      'transaction_retry_exhausted',
    ),
  }));
}

function detail(operation: string, action: typeof listAction | typeof manageAction) {
  return {
    operationId: `payment_method.${operation}`,
    'x-action': action,
    'x-exposure': `gate:${PAYMENT_METHODS_GATE}`,
    'x-authority-anchor': 'own-account',
    'x-authority-resource-types': ['access.account'],
    'x-private-response': true,
    security: [{ bearerAuth: [] }],
  };
}

type Dependencies = {
  pool: Pool;
  access: () => Access;
  clock: () => Date;
  rail?: BuyerPaymentMethodsRail;
};

export function buyerPaymentMethodRoutes(app: ReturnType<typeof createApp>, deps: Dependencies) {
  const problems = paymentProblems();
  const rail = deps.rail;
  if (
    rail &&
    (!/^pk_test_[A-Za-z0-9_]+$/.test(rail.publishableKey) || !/^[A-Za-z0-9_-]{1,64}$/.test(rail.providerNamespace))
  )
    throw new Error('Invalid test payment methods rail');
  const service = rail && createBuyerPaymentMethods({ ...rail, pool: deps.pool, clock: deps.clock });

  async function context(
    actor: Actor,
    authorize: (resource: { route: number; id: string }) => Promise<AccessCheck>,
    authorizeCommand:
      | ((resource: { route: number; id: string }, denied: () => Error) => Promise<CommandAuthorization>)
      | undefined,
    deadline: number,
    session: { readonly components: readonly SessionComponent[]; record(component: SessionComponent): void },
  ): Promise<BuyerPaymentMethodContext> {
    if (actor.kind !== 'account') throw new AuthenticationError(401, 'Bearer');
    const route = routeOf(actor.accountId);
    if (route === null) throw new ProblemError('forbidden');
    const resource = { route, id: actor.accountId };
    const ownAccount = await authorize(resource);
    const action = authorizeCommand ? manageAction : listAction;
    const gate: AccessCheck = async (client, time) => {
      const admitted = await authorizeExposureGroup({
        access: deps.access(),
        actor,
        group: PAYMENT_METHODS_GATE,
        clientAction: action,
        context: { pool: deps.pool, deadline, ...(time === undefined ? {} : { time }) },
        at: time === undefined ? deps.clock().toISOString() : authoritativeTimeValue(time),
        client,
      });
      if (!admitted) throw new PlatformClosedError();
      return true;
    };
    const check: AccessCheck = async (client, time) => (await gate(client, time)) && ownAccount(client, time);
    const ownCommand = await authorizeCommand?.(resource, () => new ProblemError('forbidden'));
    const authorization: CommandAuthorization | undefined = ownCommand && {
      ...ownCommand,
      async authorize(tx, attempt, evidence) {
        await gate(tx, attempt.time);
        return ownCommand.authorize(tx, attempt, evidence);
      },
    };
    return {
      actor,
      check,
      deadline,
      seen: session.components,
      record: (component: SessionComponent) => session.record(component),
      ...(authorization === undefined ? {} : { authorization }),
    };
  }

  function available() {
    if (!service) throw new ProblemError('dependency_unavailable');
    return service;
  }

  function setupView<T extends { clientSecret: string | null }>(result: T) {
    return { ...result, publishableKey: result.clientSecret === null ? null : rail!.publishableKey };
  }

  return app
    .get(
      '/v1/paymentMethods',
      { response: { 200: list, ...problems }, detail: detail('list', listAction) },
      async ({ actor, authorize, admission, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const read = available();
        const request = await context(actor, authorize, undefined, job.deadline, session);
        return admission.run('normal', job, () => read.list(request));
      },
    )
    .post(
      '/v1/paymentMethods/setups',
      {
        headers: t.Object({
          authorization: t.Optional(t.String()),
          [IDEMPOTENCY_HEADER]: t.String({ minLength: 3, maxLength: 1024 }),
        }),
        body: t.Object({ onSessionReuse: t.Literal(true) }, object),
        response: { 200: handoff, ...problems },
        detail: detail('begin', manageAction),
      },
      async ({ actor, authorize, authorizeCommand, admission, headers, body, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const write = available();
        const request = await context(actor, authorize, authorizeCommand, job.deadline, session);
        const requestKey = idempotencyKeyOf(headers[IDEMPOTENCY_HEADER]);
        const setup = await admission.run('normal', job, () =>
          write.begin(request, { requestKey, onSessionReuse: body.onSessionReuse }),
        );
        return setupView(setup);
      },
    )
    .post(
      '/v1/paymentMethods/setups/:id/resume',
      {
        params: idParams,
        body: emptyBody,
        response: { 200: handoff, ...problems },
        detail: detail('resume', manageAction),
      },
      async ({ actor, authorize, authorizeCommand, admission, params, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const write = available();
        const request = await context(actor, authorize, authorizeCommand, job.deadline, session);
        return setupView(await admission.run('normal', job, () => write.resume(request, params.id)));
      },
    )
    .post(
      '/v1/paymentMethods/setups/:id/confirm',
      {
        params: idParams,
        body: emptyBody,
        response: { 200: handoff, ...problems },
        detail: detail('confirm', manageAction),
      },
      async ({ actor, authorize, authorizeCommand, admission, params, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const write = available();
        const request = await context(actor, authorize, authorizeCommand, job.deadline, session);
        return setupView(await admission.run('normal', job, () => write.confirm(request, params.id)));
      },
    )
    .delete(
      '/v1/paymentMethods/:id',
      { params: idParams, response: { 200: removal, ...problems }, detail: detail('remove', manageAction) },
      async ({ actor, authorize, authorizeCommand, admission, params, job, session, set }) => {
        set.headers['cache-control'] = 'private, no-store';
        const write = available();
        const request = await context(actor, authorize, authorizeCommand, job.deadline, session);
        return admission.run('normal', job, () => write.remove(request, params.id));
      },
    );
}
