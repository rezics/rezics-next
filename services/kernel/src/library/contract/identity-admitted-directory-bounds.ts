export const LIBRARY_ADMITTED_DIRECTORY_MAX_INPUTS = 2;

export const LIBRARY_ADMITTED_DIRECTORY_METADATA = Object.freeze({
  checkpoint: 5,
  inputs: LIBRARY_ADMITTED_DIRECTORY_MAX_INPUTS + 1,
  jobSeal: 5,
  releasedPage: 17,
  copy: 3,
  insert: 3,
});

// The independent receiver first checks for pending logical scopes (one
// no-effect fence). Mixed-home closure then selects and rechecks the same job,
// opens every exact EOF, checks every job-home copy, and records one step.
// The final command charges both the event fence and native commit callback.
const metadata = LIBRARY_ADMITTED_DIRECTORY_METADATA;
export const LIBRARY_ADMITTED_DIRECTORY_CLOSING_METADATA =
  1 +
  2 * (metadata.checkpoint + metadata.inputs + metadata.jobSeal) +
  LIBRARY_ADMITTED_DIRECTORY_MAX_INPUTS * (metadata.releasedPage + metadata.copy) +
  metadata.insert +
  3;

/** Compare only the declared identity statement. Charge bytes from the original dispatch. */
export const normalizeIdentityStatement = (sql: string) =>
  sql
    .replace(/--[^\n]*/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/;$/, '')
    .trim();

/** A private statement can participate in the same exact lookup without publishing its text. */
export class IdentityStatementKey {
  readonly #key: string;

  constructor(sql: string) {
    this.#key = normalizeIdentityStatement(sql);
    Object.freeze(this);
  }

  static matches(key: string, expected: string | IdentityStatementKey): boolean {
    return key === (typeof expected === 'string' ? normalizeIdentityStatement(expected) : expected.#key);
  }
}
Object.freeze(IdentityStatementKey);
