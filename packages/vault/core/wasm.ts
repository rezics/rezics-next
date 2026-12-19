import { join } from 'node:path';

// Keep the bindgen CLI and Rust macro on the same schema without changing the global installation.
const manifest = Bun.TOML.parse(await Bun.file(join(import.meta.dir, 'Cargo.toml')).text()) as {
  target: Record<string, { dependencies: { 'wasm-bindgen': string } }>;
};
const version = manifest.target['cfg(target_arch = "wasm32")']!.dependencies['wasm-bindgen'].slice(1);
const tools = join(import.meta.dir, '.temp', 'bindgen', version);
const binary = process.platform === 'win32' ? 'wasm-bindgen.exe' : 'wasm-bindgen';
const bindgen = join(tools, 'bin', binary);

function run(...cmd: string[]) {
  const child = Bun.spawnSync(cmd, { cwd: import.meta.dir, stdout: 'inherit', stderr: 'inherit' });
  if (!child.success) process.exit(child.exitCode || 1);
}

const target = 'wasm32-unknown-unknown';
run('cargo', 'build', '--locked', '--release', '--target', target, '--target-dir', 'target');
if (!(await Bun.file(bindgen).exists())) {
  run('cargo', 'install', 'wasm-bindgen-cli', '--version', '=' + version, '--root', tools, '--locked');
}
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
