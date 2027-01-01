import { execFileSync } from 'node:child_process';

// Only indexed regular files are publishable. Exclude submodules and symlinks.
export function trackedHandbookSources(root: string) {
  const index = execFileSync('git', ['ls-files', '--stage', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  return new Set(
    index
      .split('\0')
      .filter((entry) => entry.startsWith('100'))
      .map((entry) => entry.slice(entry.indexOf('\t') + 1)),
  );
}

// URL rules shared by the publisher and callers that link to the same repository pages.
export function handbookRoute(file: string): string | undefined {
  if (!file.endsWith('.md')) return;
  if (file === 'CONTRIBUTING.md') return 'engineering/contributing';
  if (file === 'docs/README.md') return 'index';
  // Only source guides outside docs/ get an extra namespace.
  const source = !file.startsWith('docs/');
  let path: string;
  if (file.startsWith('docs/')) path = file.slice(5);
  else if (/^(?:apps|services|packages)\/[^/]+\//.test(file)) {
    if (file.endsWith('/THIRD_PARTY_NOTICES.md') || file.includes('/project.inlang/') || file.includes('/public/'))
      return;
    path = file.replace(/^([^/]+\/[^/]+)\/docs\//, '$1/').replace('/.storybook/', '/storybook/configuration/');
  } else if (/^(?:examples|ref|scripts|specs|tools)\//.test(file)) {
    path = file.replace(/^scripts\/docs\//, 'scripts/');
  } else return;
  return (
    (source ? 'engineering/' : '') +
    path
      .replace(/\/README\.md$|\.md$/, '')
      .toLowerCase()
      .replaceAll(/[._]/g, '-')
  );
}

export function slugHeading(heading: string): string {
  return heading
    .replace(/<[^>]*>/g, '')
    .replace(/\{#[^}]+\}\s*$/, '')
    .trim()
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '')
    .replace(/\s/g, '-');
}
