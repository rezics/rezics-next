// Only routing configuration, compatibility redirects and the operations table may name retired hosts.
const scan = Bun.spawnSync(
  [
    'git',
    'grep',
    '--no-color',
    '-IilE',
    '-e',
    '(^|[^a-z0-9.-])(docs|handbook|storybook(-media)?)[.]rezics[.]com([^a-z0-9-]|$)',
    '--',
    '.',
    ':(exclude)apps/handbook/cloudflare.config.ts',
    ':(exclude)apps/web/.storybook/cloudflare.config.ts',
    ':(exclude)apps/handbook/redirect/**',
    ':(exclude)docs/operations/README.md',
  ],
  { cwd: `${import.meta.dir}/..` },
);

if (scan.exitCode === 0) {
  throw new Error(`Use the rezics.dev origins in scripts/development-sites.ts for links in:\n${scan.stdout}`);
}
// git grep exits with 1 when the tree has no matches.
if (scan.exitCode !== 1) {
  throw new Error(`Could not inspect development links (git grep exited ${scan.exitCode}): ${scan.stderr}`);
}
