import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  accountInstallationEntry,
  authWorkflowStartupInputs,
  serviceInstallerSelection,
} from '../../services/kernel/scripts/installation-inputs.ts';
import {
  migrationFingerprint,
  validateKernelMigrationVersions,
} from '../../services/kernel/scripts/migration-versions.ts';

const repository = resolve(import.meta.dir, '../..');

/** Compare the build checkout with the copied native context, before opening a store. */
export function nativeInstallationInputs(root = repository) {
  const kernel = join(root, 'services/kernel');
  const stores = validateKernelMigrationVersions(kernel, new Date());
  const read = (file: string) => readFileSync(join(root, file), 'utf8');
  const digest = (file: string) =>
    createHash('sha256')
      .update(readFileSync(join(root, file)))
      .digest('hex');
  const manifest = read('package.json');
  function installer(service: 'kernel' | 'auth') {
    const { dbos, dbmate, patch } = serviceInstallerSelection(manifest, read('services/' + service + '/package.json'));
    return {
      dbmate,
      script: digest('services/' + service + '/scripts/migrations.ts'),
      sdk: { dbos, patch: patch ? { path: patch, digest: digest(patch) } : null },
    };
  }
  function sql(store: keyof typeof stores) {
    const files = stores[store];
    if (!files.length) throw Error('Missing native migrations for ' + store);
    return { files: files.length, digest: migrationFingerprint(files, kernel) };
  }

  const shared = installer('kernel');
  const { sdk, ...auth } = installer('auth');
  return {
    Main: { sql: sql('Main'), installer: shared },
    Platform: {
      sql: sql('Platform'),
      installer: shared,
      selection: digest('services/platform/db/shared.txt'),
      selector: digest('services/kernel/scripts/migration-versions.ts'),
    },
    Auth: {
      sql: sql('Auth'),
      entry: digest(accountInstallationEntry),
      installer: auth,
      startup: { sdk, sources: migrationFingerprint(authWorkflowStartupInputs, root) },
    },
    lockfile: digest('bun.lock'),
  };
}

if (import.meta.main) {
  const inputs = nativeInstallationInputs();
  if (process.argv[2] === '--print') {
    console.log(JSON.stringify(inputs, null, 2));
  } else {
    const expected: Record<string, unknown> = JSON.parse(
      readFileSync(join(import.meta.dir, 'analysis/native-installation.json'), 'utf8'),
    );
    for (const [key, actual] of Object.entries(inputs)) {
      if (!isDeepStrictEqual(actual, expected?.[key])) throw Error('Native installation inputs differ for ' + key);
    }
  }
}
