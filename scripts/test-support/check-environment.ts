import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { CHECK_LEDGER_DIRECTORY_ENV, mainCheckout, writeLedger, type CheckLedgerEntry } from '../check-ledger.ts';
import { isCheckHostRunCandidate } from '../check-placement.ts';

function placementKey(key: string): boolean {
  return (
    key.startsWith('REZICS_CHECK_') ||
    key.startsWith('REZICS_STACK_') ||
    key === 'KERNEL_CHECK_REMOTE' ||
    key === 'KERNEL_CHECK_ON_REMOTE'
  );
}

export function cleanTestEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const clean = { ...environment };
  for (const key of Object.keys(clean)) {
    if (placementKey(key) && key !== CHECK_LEDGER_DIRECTORY_ENV) delete clean[key];
  }
  return clean;
}

function filesUnder(directory: string): string[] {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

export function isolateCheckSuite(repository: string, root: string) {
  const inherited = Object.entries(process.env).filter(([key]) => placementKey(key));
  const checkout = mainCheckout(repository);
  const realLedger = join(checkout, '.temp/check-ledger');
  const before = new Set(filesUnder(realLedger));
  const privateLedger = join(root, 'check-ledger');
  const ownedFiles = new Set<string>();
  const logicalChecks = new Set<string>();
  for (const [key] of inherited) delete process.env[key];
  process.env[CHECK_LEDGER_DIRECTORY_ENV] = privateLedger;

  // Even a filtered test or a transport-only scenario must demonstrate a successful private write.
  const witness = randomUUID();
  writeLedger({ runId: witness, argv: [root], start: new Date().toISOString(), terminalStatus: 'passed' }, checkout);

  function entries(directory = privateLedger): CheckLedgerEntry[] {
    return filesUnder(directory)
      .filter((file) => file.endsWith('.json'))
      .map((file) => {
        const entry: CheckLedgerEntry = JSON.parse(readFileSync(file, 'utf8'));
        assert.equal(basename(file), `${entry.runId}.json`);
        ownedFiles.add(basename(file));
        assert(
          !existsSync(join(realLedger, entry.start.slice(0, 10), basename(file))),
          'Private run has a main ledger copy',
        );
        return entry;
      });
  }

  function verifyFixture(directory: string) {
    // A child Git repository is its own main checkout. Inspect its fallback before removing the fixture.
    assert.deepEqual(filesUnder(join(directory, '.temp/check-ledger')), [], 'Check fixture used its default ledger');
    // A detached runner can write only relative argv. Its result still records the logical id, even if a
    // misplaced ledger entry has no private copy or a rerun has a different physical id.
    const results = join(directory, '.temp/goal/checks/results');
    if (existsSync(results)) {
      for (const file of readdirSync(results)) {
        if (file.endsWith('.json')) logicalChecks.add(basename(file, '.json'));
      }
    }
  }

  return {
    entries,
    verifyFixture,
    fixtureLedger(directory: string) {
      return join(privateLedger, basename(directory));
    },
    finish(directories: readonly string[] = []) {
      try {
        assert.equal(process.env[CHECK_LEDGER_DIRECTORY_ENV], privateLedger);
        verifyFixture(root);
        for (const directory of directories) verifyFixture(directory);
        assert(
          entries().some((entry) => entry.runId === witness),
          'Missing private check ledger witness',
        );
        // A remote candidate has a private checkout. Local worktrees share their Git main checkout with other workers.
        const privateCheckout = isCheckHostRunCandidate(checkout);
        for (const file of filesUnder(realLedger)) {
          if (before.has(file)) continue;
          assert(!privateCheckout && !ownedFiles.has(basename(file)), `Check suite wrote to ${file}`);
          // An exclusive write to the shared ledger may have no corresponding private entry.
          if (file.endsWith('.json') && lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
            const contents = readFileSync(file, 'utf8');
            assert(!contents.includes(root), `Check suite wrote to ${file}`);
            if (logicalChecks.size) {
              let entry: CheckLedgerEntry;
              try {
                entry = JSON.parse(contents);
              } catch {
                continue; // A malformed, unrelated ledger entry establishes no ownership.
              }
              assert(
                !entry?.logicalCheckId || !logicalChecks.has(entry.logicalCheckId),
                `Check suite wrote to ${file}`,
              );
            }
          }
        }
      } finally {
        for (const key of Object.keys(process.env)) if (placementKey(key)) delete process.env[key];
        for (const [key, value] of inherited) if (value !== undefined) process.env[key] = value;
      }
    },
  };
}
