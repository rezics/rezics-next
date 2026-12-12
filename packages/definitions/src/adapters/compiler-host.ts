import {
  createFilterConstruction,
  parseFilter,
  walkFilter,
  type FilterDocument,
  type FilterRelease,
} from '@rezics/filter';
import { posix } from 'node:path';
import { safePattern } from '../pattern-safety.ts';
import { valueSchema } from '../portable.ts';
import { createCompilerApplication, type CompilerApplication, type CompilerHost } from '../compiler/application.ts';

/** Bind Filter admission, POSIX path, YAML parse and isolated pattern evaluation. */
export function createCompilerHost(): CompilerHost {
  return {
    posixJoin: (...parts) => posix.join(...parts),
    posixDirname: (path) => posix.dirname(path),
    posixBasename: (path) => posix.basename(path),
    posixNormalize: (path) => posix.normalize(path),
    posixRelative: (from, to) => posix.relative(from, to),
    yamlParse: (text) => Bun.YAML.parse(text),
    safePattern,
    filterConstruction: (release) => createFilterConstruction(release as FilterRelease),
    parseFilter,
    walkFilter: (document) => walkFilter(document as FilterDocument),
  };
}

let native: CompilerApplication | undefined;

/** Existing compiler, CLI and native root bind this host once per process. Later compilers do not replace it. */
export function nativeCompiler(): CompilerApplication {
  native ??= createCompilerApplication(createCompilerHost());
  return native;
}

/** Only module-generated primitives enter this table. The wildcard IRI keeps its zero-step structural proof. */
export function initializeValuePatternCheck(check: CompilerHost['safePattern']): CompilerHost['safePattern'] {
  const sources = new Set<string>();
  function collect(value: unknown): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === 'pattern' && typeof child === 'string') sources.add(child);
      else collect(child);
    }
  }
  // Document and monolingual text share one language pattern. Bounds and exact amounts share the same sources.
  for (const datatype of ['wikibase-item', 'media', 'url', 'document', 'time', 'quantity'] as const)
    collect(valueSchema(datatype));
  collect(valueSchema('quantity', { integer: true }));
  const fixed = Object.freeze([...sources]);
  for (const source of fixed) if (!check(source)) return check;
  return (source) => (typeof source === 'string' && fixed.includes(source)) || check(source);
}

let stored: CompilerApplication['validateRelease'] | undefined;

/** Bind the unchanged validator to one native checker at reader initialization. No caller supplies proofs. */
export function storedReleaseValidator(): CompilerApplication['validateRelease'] {
  if (!stored) {
    const host = createCompilerHost();
    host.safePattern = initializeValuePatternCheck(host.safePattern);
    stored = createCompilerApplication(host).validateRelease;
  }
  return stored;
}
