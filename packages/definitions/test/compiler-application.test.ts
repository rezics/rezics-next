import { expect, test } from 'bun:test';
import { createCompilerApplication, type CompilerHost } from '../src/compiler/application.ts';
import { createCompilerHost, initializeValuePatternCheck, nativeCompiler } from '../src/adapters/compiler-host.ts';
import { bundledRelease } from '../src/bundled.ts';
import { RELEASE_FORMAT } from '../src/portable.ts';
import { storedReleaseValidator } from '../src/index.ts';

function fakeHost(overrides: Partial<CompilerHost> = {}): CompilerHost {
  return {
    posixJoin: (...parts) => parts.join('/'),
    posixDirname: (path) => path.slice(0, Math.max(0, path.lastIndexOf('/'))),
    posixBasename: (path) => path.slice(path.lastIndexOf('/') + 1),
    posixNormalize: (path) => path,
    posixRelative: (_from, to) => to,
    yamlParse: (text) => JSON.parse(text),
    safePattern: () => true,
    filterConstruction: () => ({
      validateFilter: () => [],
      qualifiers: () => new Set(),
    }),
    parseFilter: (input) => input,
    walkFilter: function* () {},
    ...overrides,
  };
}

test('compiler application admits the bundled release through the native host', () => {
  expect(nativeCompiler().validateRelease(bundledRelease)).toEqual([]);
  expect(bundledRelease.format).toBe(RELEASE_FORMAT);
});

test('compiler application refuses an oversized collection without Filter or pattern evaluation', () => {
  let filterCalls = 0;
  let patternCalls = 0;
  const compiler = createCompilerApplication(
    fakeHost({
      filterConstruction: () => {
        filterCalls += 1;
        return { validateFilter: () => [], qualifiers: () => new Set() };
      },
      safePattern: () => {
        patternCalls += 1;
        return true;
      },
    }),
  );
  const types: Record<string, unknown> = {};
  for (let i = 0; i < 1025; i += 1) types[`ex:T${i}`] = {};
  expect(compiler.releaseAdmission({ types })).toContainEqual({ pointer: '/types', code: 'limit' });
  expect(filterCalls).toBe(0);
  expect(patternCalls).toBe(0);
});

test('nested nonempty Filter operations keep the supplied compiler after another compiler runs', () => {
  const leaked = [{ pointer: '/leaked', problem: 'nested', code: 'invalid' }] as const;
  const releaseWithFilter = structuredClone(bundledRelease);
  releaseWithFilter.filters = {
    ...releaseWithFilter.filters,
    'compiler/nested': {
      labels: { en: 'Nested filter' },
      filter: { type: { in: ['schema:Book'] } },
    },
  };
  let nested = false;
  const inner = createCompilerApplication(
    fakeHost({
      filterConstruction: () => ({
        validateFilter: () => leaked,
        qualifiers: () => new Set(['inner:qualifier']),
      }),
    }),
  );
  const outer = createCompilerApplication(
    fakeHost({
      filterConstruction: (release) => {
        inner.validateRelease(releaseWithFilter);
        nested = true;
        const construction = createCompilerHost().filterConstruction(release);
        return {
          validateFilter: () => [],
          qualifiers: (property) => construction.qualifiers(property),
        };
      },
    }),
  );
  expect(outer.validateRelease(releaseWithFilter)).toEqual([]);
  expect(nested).toBe(true);
  expect(inner.validateRelease(releaseWithFilter).some((item) => item.pointer.endsWith('/leaked'))).toBe(true);
});

test('stored checks prove each fixed source once and delegate every other exact spelling', () => {
  const calls: unknown[] = [];
  const check = (source: unknown) => {
    calls.push(source);
    return true;
  };
  const prepared = initializeValuePatternCheck(check);
  const fixed = calls.splice(0);
  expect(fixed).toHaveLength(7);
  expect(new Set(fixed).size).toBe(7);
  for (const source of fixed) expect(prepared(source)).toBe(true);
  expect(calls).toEqual([]);
  const changed = String(fixed[0]) + 'x';
  prepared(changed);
  prepared(changed);
  prepared(null);
  expect(calls).toEqual([changed, changed, null]);

  // A failed initialization delegates even previously successful members. Another host stays independent.
  const refuse = (source: unknown) => source !== fixed[1];
  expect(initializeValuePatternCheck(refuse)).toBe(refuse);
  expect(prepared(fixed[1])).toBe(true);
});

test('a stored validation still walks mismatched schemas and checks every mutated graph', () => {
  const validate = storedReleaseValidator();
  expect(storedReleaseValidator()).toBe(validate);
  const release = structuredClone(bundledRelease);
  expect(validate(release)).toEqual([]);
  const item = release.properties['bf:hasPart']!;
  item.value = { ...item.value, pattern: '^(a+)+$' };
  const issues = validate(release);
  expect(issues).toContainEqual({ pointer: '/properties/bf:hasPart/value', code: 'invalid' });
  expect(issues).toContainEqual({ pointer: '/properties/bf:hasPart/value/pattern', code: 'unsafe_pattern' });
  expect(issues).toEqual(nativeCompiler().validateRelease(release));

  let reads = 0;
  Object.defineProperty(item, 'value', {
    enumerable: true,
    get() {
      reads++;
      return {};
    },
  });
  expect(validate(release)).toEqual([{ pointer: '', code: 'invalid' }]);
  expect(reads).toBe(0);
});
