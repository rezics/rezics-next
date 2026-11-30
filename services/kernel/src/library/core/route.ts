/** UUID route extraction. Duplicates the Platform helper so core stays free of adapter imports. */

const ROUTABLE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function routeOf(id: string): number | null {
  if (typeof id !== 'string' || !ROUTABLE_UUID.test(id)) return null;
  // Bytes 10 and 11 occupy the first four hex digits after the last hyphen.
  return Number.parseInt(id.slice(24, 28), 16);
}

export function partitionOf(route: number): number {
  return route >>> 4;
}
