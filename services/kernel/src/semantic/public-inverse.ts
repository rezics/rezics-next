import { accessRoot } from '../access/derived-access.ts';
import { nativePolicyCatalogueForAccess } from '../access/policy-core.ts';
import { snapshotReadActor, type Access, type Actor } from '../request/access.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { inPublicStatementScope } from './statement-disclosure.ts';

type Dispatch = (request: Request) => Promise<Response>;
type Selection = { properties: readonly string[]; limit: number };
type Offer = {
  subject: string;
  context: string | undefined;
  selection?: Selection;
  current: (actor: Actor) => boolean;
  observe: () => void;
};
const mounted = new WeakMap<Request, Offer>();
const claims = new WeakMap<Offer, Selection>();

function sameViewer(a: Actor, b: Actor): boolean {
  if (a.kind === 'anonymous') return b.kind === 'anonymous';
  return (
    b.kind === 'account' &&
    a.accountId === b.accountId &&
    a.authnEpoch === b.authnEpoch &&
    a.clientId === b.clientId &&
    a.requestedBy === b.requestedBy &&
    a.scopes.length === b.scopes.length &&
    a.scopes.every((scope, i) => scope === b.scopes[i])
  );
}

/** No header or query parameter can join this operation. Only the exact nested
 * GET and the configured page's separate closing GET can take their own offer. */
export function publicInverseVisit(subject: string, actor: Actor, incoming: Request, context?: string) {
  const expected = snapshotReadActor(actor);
  const bearer = incoming.headers.get('authorization');
  let changed = false;
  let started = false;
  let proved = false;
  let used = false;
  let closed = false;
  const dispatch = async (request: Request, send: Dispatch, selection?: Selection) => {
    if (!selection && !used) return send(request);
    if (selection && started) {
      changed = true;
      return send(request);
    }
    started = true;
    const headers = new Headers(request.headers);
    const intact = () =>
      request.method === 'GET' &&
      !request.signal.aborted &&
      request.headers.get('authorization') === bearer &&
      incoming.headers.get('authorization') === bearer &&
      [...headers].every(([k, v]) => request.headers.get(k) === v) &&
      [...request.headers.keys()].every((k) => headers.has(k));
    const offer: Offer = {
      subject,
      context,
      ...(selection
        ? { selection: { limit: selection.limit, properties: Object.freeze([...selection.properties]) } }
        : {}),
      current(actual) {
        if (!intact() || !sameViewer(expected, actual)) changed = true;
        return !changed;
      },
      observe() {
        if (selection) proved = true;
        else closed = true;
      },
    };
    mounted.set(request, offer);
    try {
      return await send(request);
    } finally {
      mounted.delete(request);
      claims.delete(offer);
      if (!intact()) changed = true;
    }
  };
  return {
    subject,
    context,
    dispatch,
    use() {
      if (used || changed || !proved) return false;
      used = true;
      return true;
    },
    complete: () =>
      !started ||
      (!changed &&
        (!used || closed) &&
        sameViewer(expected, actor) &&
        incoming.headers.get('authorization') === bearer),
  };
}
export type PublicInverseVisit = ReturnType<typeof publicInverseVisit>;

export function claimPublicInverseSet(
  request: Request,
  actor: Actor,
  access: () => Access,
  subject: string,
  property: string,
  limit: number,
  definitions: object,
  context?: string,
): Offer | undefined {
  const offer = mounted.get(request);
  if (!offer?.selection) return;
  mounted.delete(request);
  const { properties } = offer.selection;
  if (
    !offer.current(actor) ||
    !inPublicStatementScope() ||
    offer.subject !== subject ||
    offer.context !== context ||
    offer.selection.limit !== limit ||
    properties[0] !== property ||
    properties.length !== 4 ||
    new Set(properties).size !== 4 ||
    properties.some((key) => key === 'schema:exampleOfWork' || !Object.hasOwn(definitions, key))
  )
    return;
  const installed = access();
  if (accessRoot(installed) !== installed || !nativePolicyCatalogueForAccess(installed)) return;
  claims.set(offer, offer.selection);
  return offer;
}

export function takePublicInverseSet(offer: Offer, subject: string, property: string, limit: number, context: string) {
  const selection = claims.get(offer);
  claims.delete(offer);
  if (
    inPublicStatementScope() &&
    offer.subject === subject &&
    (offer.context ?? GLOBAL_SUBJECT_CONTEXT) === context &&
    selection?.limit === limit &&
    selection.properties[0] === property
  )
    return { peers: selection.properties.slice(1), observe: offer.observe };
}

/** Called only on native Subject success, after its fresh authorization. */
export function closePublicInverseVisit(request: Request, actor: Actor, subject: string, context?: string): void {
  const offer = mounted.get(request);
  if (!offer || offer.selection) return;
  mounted.delete(request);
  if (offer.subject === subject && offer.context === context && inPublicStatementScope() && offer.current(actor))
    offer.observe();
}
