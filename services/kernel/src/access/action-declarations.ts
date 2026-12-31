import { readFileSync } from 'node:fs';
import type { VAULT_GATE_ACTION } from '@rezics/access';
import type { ACCOUNT_AUTHENTICATOR_GATE, AdminProduct } from '@rezics/auth-contract';
import type { ActionCatalogue, ActionMetadata } from '../request/access.ts';

/** Fixed native checks without mounted routes; call sites are listed in the Access README. */
export const DEVICE_AUTHORIZATION_GATE = 'device_authorization';
export const DEVICE_AUTHORIZATION_GATE_ACTION = `gate:${DEVICE_AUTHORIZATION_GATE}` as const;
/** The Account administration profile can only delegate these fixed products on Global. */
export const PLATFORM_PRODUCT_GATES = Object.freeze({
  account_authenticator: 'gate:account_authenticator' satisfies `gate:${typeof ACCOUNT_AUTHENTICATOR_GATE}`,
  device_authorization: DEVICE_AUTHORIZATION_GATE_ACTION,
  vault: 'gate:vault' satisfies typeof VAULT_GATE_ACTION,
  realm_discussion_classification: 'gate:realm_discussion_classification',
  realm_book_labels: 'gate:realm_book_labels',
  economy: 'gate:economy',
  platform_agent: 'gate:platform_agent',
  interactive_post_read: 'gate:interactive_post_read',
  interactive_post_run: 'gate:interactive_post_run',
  interactive_post_author: 'gate:interactive_post_author',
  interactive_post_review: 'gate:interactive_post_review',
} as const satisfies { [K in AdminProduct]: `gate:${K}` });

export const INTERNAL_ACTIONS: ActionCatalogue = new Map<string, ActionMetadata>([
  ['gate:any', { anonymous: false }],
  ...Object.values(PLATFORM_PRODUCT_GATES).map((action) => [action, { anonymous: false }] as const),
  ['account:manage', { anonymous: false }],
  ['account:delete', { anonymous: false, replay: 'self-account-read' }],
  ['account:assign_reserved_handle', { anonymous: false }],
  ['organization:create', { anonymous: false }],
  ['organization:membership', { anonymous: false }],
  ['client:manage', { anonymous: false }],
  ['access:delegate', { anonymous: false }],
  ['account:renew_cleanup', { anonymous: false }],
]);

/** Also called at kernel startup, before its lazy Access is first used. */
export function assertInternalActionDeclarations(actions: ActionCatalogue): void {
  for (const [action, internal] of INTERNAL_ACTIONS) {
    const mounted = actions.get(action);
    if (
      mounted &&
      (mounted.anonymous !== internal.anonymous ||
        mounted.replay !== internal.replay ||
        mounted['x-resource-types'] !== internal['x-resource-types'])
    )
      throw new Error(`${action}: declaration conflicts with internal Access action`);
  }
}

export function accessActionCatalogue(declared: ActionCatalogue) {
  assertInternalActionDeclarations(declared);
  const actions = new Map([...declared].map(([action, metadata]) => [action, { ...metadata }]));
  for (const [action, metadata] of INTERNAL_ACTIONS) {
    if (!actions.has(action)) actions.set(action, { ...metadata });
  }
  return actions;
}

/** A shared native declaration has no writable Map or mutable metadata exposed to a host factory. */
function releasedActions(actions: ActionCatalogue): ActionCatalogue {
  for (const metadata of actions.values()) {
    if (metadata['x-resource-types']) Object.freeze(metadata['x-resource-types']);
    Object.freeze(metadata);
  }
  const view: ActionCatalogue = {
    size: actions.size,
    get: (name) => actions.get(name),
    has: (name) => actions.has(name),
    keys: () => actions.keys(),
    values: () => actions.values(),
    entries: () => actions.entries(),
    [Symbol.iterator]: () => actions.entries(),
    forEach(callback, receiver) {
      for (const [name, metadata] of actions) callback.call(receiver, metadata, name, view);
    },
  };
  return Object.freeze(view);
}

let released: { declared: ActionCatalogue; effective: ActionCatalogue } | undefined;

/** Only the default release can share a policy. Custom mounts keep their own declarations and roles. */
export function defaultKernelActions(): ActionCatalogue {
  if (!released) {
    const declared = releasedActions(declaredAccountActions());
    released = { declared, effective: releasedActions(accessActionCatalogue(declared)) };
  }
  return released.declared;
}

export function effectiveAccessActions(declared: ActionCatalogue): ActionCatalogue {
  return released && released.declared === declared ? released.effective : accessActionCatalogue(declared);
}

export function isDefaultAccessActions(actions: ActionCatalogue) {
  return released !== undefined && actions === released.effective;
}

export const ACCOUNT_INFERENCE_MOUNTS = {
  recovery: ['economy-inference'],
  hosted: ['economy-inference', 'hosted-inference'],
} as const;

/** Trusted release artifact only. Keep the declaration boundary independent of HTTP and SQL.
 * Resource resolution and user-specific decisions still belong to native Access. */
export function declaredAccountActions(inference?: keyof typeof ACCOUNT_INFERENCE_MOUNTS): ActionCatalogue {
  const mounts: readonly string[] = inference === undefined ? [] : ACCOUNT_INFERENCE_MOUNTS[inference];
  const missing = new Set(mounts);
  const rows: unknown = JSON.parse(
    readFileSync(new URL('../../../../contracts/actions.json', import.meta.url), 'utf8'),
  );
  if (!Array.isArray(rows) || !rows.length) throw new Error('Missing action declarations');
  const actions = new Map<string, ActionMetadata>();
  for (const row of rows) {
    if (!Array.isArray(row) || (row.length !== 2 && row.length !== 3)) throw new Error('Invalid action declaration');
    const [name, metadata, mount] = row;
    if (row.length === 3) {
      if (typeof mount !== 'string' || !mount) throw new Error('Invalid Account action mount');
      if (!mounts.includes(mount)) continue;
      missing.delete(mount);
    }
    if (
      typeof name !== 'string' ||
      !/^[a-z][a-z_]*:[a-z][a-z_]*$/.test(name) ||
      actions.has(name) ||
      !metadata ||
      typeof metadata.anonymous !== 'boolean' ||
      (metadata.authority !== undefined && metadata.authority !== 'own-account') ||
      (metadata.replay !== undefined && metadata.replay !== 'self-account-read') ||
      (metadata['x-resource-types'] !== undefined &&
        (!Array.isArray(metadata['x-resource-types']) ||
          !metadata['x-resource-types'].length ||
          new Set(metadata['x-resource-types']).size !== metadata['x-resource-types'].length ||
          metadata['x-resource-types'].some(
            (value: unknown) => typeof value !== 'string' || !/^[a-z][a-z0-9_.-]*$/.test(value),
          ))) ||
      Object.keys(metadata).some((key) => !['anonymous', 'authority', 'replay', 'x-resource-types'].includes(key))
    )
      throw new Error('Invalid action declaration');
    actions.set(name, metadata);
  }
  if (!actions.size) throw new Error('Missing action declarations');
  if (missing.size) throw new Error('Missing configured Account actions');
  return actions;
}
