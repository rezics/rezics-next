import type { AnyRouter } from '@tanstack/react-router';

type Location = AnyRouter['state']['location'];
type Entry = { key: string; href: string };
type Prefix = {
  origin: Entry;
  reader: string;
  query: string;
  type: string | undefined;
  returning: boolean;
  stop(): void;
};

// One public suggestion round trip. Never serialize the prefix, viewer, results or option selection.
const prefixes = new WeakMap<AnyRouter, Prefix>();

function entry(location: Location): Entry | undefined {
  const key = location.state.__TSR_key;
  return key ? { key, href: location.publicHref } : undefined;
}

function sameEntry(a: Entry, b: Location) {
  return a.key === b.state.__TSR_key && a.href === b.publicHref;
}

export function retirePrefix(router: AnyRouter) {
  prefixes.get(router)?.stop();
  prefixes.delete(router);
}

export function capturePrefix(router: AnyRouter, href: string, reader: string, query: string, type?: string) {
  retirePrefix(router);
  const origin = entry(router.state.location);
  if (!origin) return;
  const destination = new URL(href, 'https://rezics.invalid').pathname;
  let subject: Entry | undefined;
  const stop = router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (!subject && toLocation.publicHref === destination) subject = entry(toLocation);
    else if (subject && sameEntry(origin, toLocation)) pending.returning = true;
    else if (!subject || pending.returning || !sameEntry(subject, toLocation)) retirePrefix(router);
  });
  const pending = { origin, reader, query, type, stop, returning: false };
  prefixes.set(router, pending);
}

export function returningPrefix(router: AnyRouter, location: Location, reader: string | null) {
  const prefix = prefixes.get(router);
  if (!prefix?.returning || !sameEntry(prefix.origin, location)) return;
  retirePrefix(router);
  if (prefix.reader === reader) return { query: prefix.query, type: prefix.type };
}
