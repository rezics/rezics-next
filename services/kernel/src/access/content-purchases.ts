import type { Access, AccessConfig, AccessFactory, AccessContext } from '../request/access.ts';
import type { ContentBuyerSource, ContentPostBenefit, ContentEditionBenefit } from './content-benefit.ts';

type Sources = Readonly<{
  pool: AccessContext['pool'];
  post: ContentBuyerSource<ContentPostBenefit>;
  edition: ContentBuyerSource<ContentEditionBenefit>;
}>;

type Binding = Sources & { readonly wrapped: boolean };

// The deadline client has a different identity. Carry only a refusal across
// that boundary, so permission can check the actual selected benefit.
export const foreignPurchasePool = Symbol('foreign Content purchase pool');

const opening = Symbol('native Content purchases');
type Configuration = { [opening]?: unknown };

/** A shallow copy can carry this opening only while the synchronous Access
 * factory runs. The config exposes no operations or observations.
 */
class Opening {
  #sources: Binding | undefined;

  constructor(sources: Binding) {
    this.#sources = Object.freeze(sources);
    // The constructor and the private read operation must stay inside Access.
    Object.setPrototypeOf(this, null);
    Object.freeze(this);
  }

  static take(value: unknown): Binding | undefined {
    if (!value || typeof value !== 'object' || !(#sources in value)) return undefined;
    const sources = value.#sources;
    value.#sources = undefined;
    return sources;
  }
}

export function withContentPurchases(factory: AccessFactory, config: AccessConfig, sources: Sources): Access {
  const value = new Opening({ ...sources, wrapped: false });
  try {
    const bound = { ...config, [opening]: value };
    return factory(bound);
  } finally {
    Opening.take(value);
  }
}

/** The authenticating factory checks the original pool before lending a
 * deadline client to its private permission instance. A standalone permission
 * factory sees the original client directly.
 */
export function forwardContentPurchases(config: AccessConfig) {
  const sources = takeContentPurchases(config);
  if (!sources) return undefined;
  return {
    pool: sources.pool,
    permission: { [opening]: new Opening({ ...sources, wrapped: true }) },
  };
}

export function takeContentPurchases(config: object): Binding | undefined {
  return Opening.take((config as Configuration)[opening]);
}
