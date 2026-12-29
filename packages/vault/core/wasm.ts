import { join } from 'node:path';

// Keep the bindgen CLI and Rust macro on the same schema without changing the global installation.
const manifest = Bun.TOML.parse(await Bun.file(join(import.meta.dir, 'Cargo.toml')).text()) as {
  target: Record<string, { dependencies: { 'wasm-bindgen': string } }>;
};
const pin = manifest.target['cfg(target_arch = "wasm32")']!.dependencies['wasm-bindgen'];
if (!/^=\d+\.\d+\.\d+$/.test(pin)) throw new Error('Pin wasm-bindgen to an exact version in Cargo.toml');
const version = pin.slice(1);
const tools = join(import.meta.dir, '.temp', 'bindgen', version);
const binary = process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen';
const bindgen = join(tools, 'bin', binary);

function run(...cmd: string[]) {
  const child = Bun.spawnSync(cmd, { cwd: import.meta.dir, stdout: 'inherit', stderr: 'inherit' });
  if (!child.success) process.exit(child.exitCode || 1);
}

if (!(await Bun.file(bindgen).exists())) {
  run('cargo', 'install', 'wasm-bindgen-cli', '--version', pin, '--root', tools, '--locked');
}
// A restored CLI can exist without Cargo's installation metadata.
const cli = Bun.spawnSync([bindgen, '--version'], { cwd: import.meta.dir, stdout: 'pipe', stderr: 'inherit' });
if (!cli.success || cli.stdout.toString().trim() !== `wasm-bindgen ${version}`)
  throw new Error(`Expected wasm-bindgen ${version} at ${bindgen}. Replace the cached CLI before building Vault.`);

const target = 'wasm32-unknown-unknown';
run('cargo', 'build', '--locked', '--release', '--target', target, '--target-dir', 'target');
run(
  bindgen,
  '--target',
  'web',
  '--no-typescript',
  '--out-dir',
  'pkg',
  '--out-name',
  'vault_core',
  join('target', target, 'release', 'rezics_vault_core.wasm'),
);
