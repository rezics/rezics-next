import { isRecord } from './reading-values';

export type Node = { type: string; props: Record<string, unknown> };
export type Read = { status: number; body: unknown };

/** A work's own characters, distinct from the inverse roles on an actor or voice artist. */
export function isWorkCharacterList(node: Node) {
  return (
    node.type === 'Appearances' && node.props.direction === 'forward' && node.props.property === 'schema:character'
  );
}

export function isWorkCharacterPreview(node: Node) {
  return isWorkCharacterList(node) && !node.props.paged;
}

// People overview nodes have short local names. Works uses one inverse credit stream per property.
export function profileWorkStream(type: string | undefined, property: unknown) {
  const roles =
    type === 'schema:Person'
      ? ['schema:author', 'schema:illustrator', 'schema:director', 'schema:musicBy', 'wdt:P725']
      : type === 'schema:Organization'
        ? ['schema:publisher', 'schema:productionCompany', 'wdt:P178']
        : [];
  return typeof property === 'string' && roles.includes(property) ? `credit-${property.replace(':', '-')}` : undefined;
}

export function* walk(nodes: readonly unknown[]): Generator<Node> {
  for (const node of nodes) {
    if (!isRecord(node) || typeof node.type !== 'string' || !isRecord(node.props)) continue;
    yield node as Node;
    for (const value of Object.values(node.props)) if (Array.isArray(value)) yield* walk(value);
  }
}
