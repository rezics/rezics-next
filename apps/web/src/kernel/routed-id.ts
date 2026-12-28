import * as v from 'valibot';

/** Match Kernel's routeOf input. Each declaration owns its schema and regular expression. */
export function routedIdSchema() {
  return v.pipe(v.string(), v.regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/));
}
