import { Range, rcompare, valid } from 'semver';

export type VersionMatch = 'match' | 'mismatch' | 'unsupported-constraint' | 'unknown-version';

const zeroes = /^0+(?=\d)/u;
const decimal = (parts: string) =>
  parts
    .split('.')
    .map((part) => part.replace(zeroes, ''))
    .join('.');

// Catalogue versions are publisher labels. Recognize numeric core components only. Keep prerelease
// and build identifiers intact and never extract a number from a product name or a date.
export function numericVersion(label?: string): string | undefined {
  if (!label || label.length > 256) return;
  const match = /^v?(\d+(?:\.\d+){0,2})([-+].+)?$/u.exec(label);
  if (!match) return;
  const core = decimal(match[1]!).split('.');
  if (core.length === 1 && match[2]) return;
  while (core.length < 3) core.push('0');
  const normalized = core.join('.') + (match[2] ?? '');
  return valid(normalized) ? normalized : undefined;
}

const lexical = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

type Label = { packageId: string; releaseId: string; version?: string | undefined };

export function preferRelease(a: Label, b: Label) {
  const left = numericVersion(a.version);
  const right = numericVersion(b.version);
  if (left && right) {
    const order = rcompare(left, right);
    if (order) return order;
  } else if (left || right) {
    return left ? -1 : 1;
  }
  return lexical(a.packageId, b.packageId) || lexical(a.releaseId, b.releaseId);
}

type Predicate = (label?: string) => VersionMatch;

function predicate(expression: string): Predicate {
  // Exact labels may contain spaces or punctuation that would otherwise have special range meaning.
  if (expression.startsWith('=')) {
    const exact = expression.replace(/^==?\s*/u, '');
    if (!exact) return () => 'unsupported-constraint';
    const numeric = numericVersion(exact);
    return (label) =>
      !label
        ? 'unknown-version'
        : label === exact || (numeric !== undefined && numericVersion(label) === numeric)
          ? 'match'
          : 'mismatch';
  }
  if (expression.length > 256 || expression.split('||').some((part) => !part.trim()))
    return () => 'unsupported-constraint';
  const normalized = expression.replace(
    /(^|[\s|<>=~^])v?(\d+(?:\.\d+){0,2})/gu,
    (_, prefix: string, core: string) => prefix + decimal(core),
  );
  try {
    const range = new Range(normalized);
    return (label) => {
      const version = numericVersion(label);
      if (!version) return 'unknown-version';
      return range.test(version) ? 'match' : 'mismatch';
    };
  } catch {
    // A single publisher tag can be compared for equality. Expressions in other range languages
    // are unresolved so clients can ask the relevant tool for evidence instead of guessing.
    if (/^[\p{L}\p{N}_][\p{L}\p{N}_.:+-]*$/u.test(expression))
      return (label) => (!label ? 'unknown-version' : label === expression ? 'match' : 'mismatch');
    return () => 'unsupported-constraint';
  }
}

export function versionMatcher() {
  const compiled = new Map<string, Predicate>();
  return (label?: string, constraint?: string): VersionMatch => {
    if (constraint === undefined) return 'match';
    let test = compiled.get(constraint);
    if (!test) {
      test = predicate(constraint);
      compiled.set(constraint, test);
    }
    return test(label);
  };
}

// An alias can declare its own exact target version. A version range does not identify one version.
export function advertisedVersion(declaration?: string): string | undefined {
  if (!declaration) return;
  if (declaration.startsWith('=')) return declaration.replace(/^==?\s*/u, '') || undefined;
  if (numericVersion(declaration) || /^[\p{L}\p{N}_][\p{L}\p{N}_.:+-]*$/u.test(declaration)) return declaration;
}
