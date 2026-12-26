export type ExtensionDependency = {
  id: string;
  version: string;
  optional?: boolean;
  /** An unverified owner/repo suggestion. Never a package identity or a download instruction. */
  github?: string;
};

export type ResolvedDependency = ExtensionDependency & {
  status: 'ready' | 'missing' | 'disabled' | 'revoked' | 'incompatible' | 'blocked' | 'cycle';
  installedVersion?: string;
  chain?: string[];
};

export type ExtensionDependencyPlan = {
  blocked: boolean;
  dependencies: ResolvedDependency[];
  requiredBy: string[];
  affected: string[];
  changes?: { added: ExtensionDependency[]; removed: ExtensionDependency[] };
};

export const maxExtensionDependencies = 16;
const part = '(?:0|[1-9][0-9]{0,8})';
const version = [part, part, part].join('\\.');
export const dependencyVersionPattern = new RegExp(`^(?:[~^]?${version}|[<>]=?${version}(?: [<>]=?${version})?)$`, 'u');
export const dependencyGitHubPattern =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?\/(?!\.{1,2}$)[a-zA-Z0-9_.-]{1,100}$/u;

const release = new RegExp('^' + version + '$', 'u');

/** Browser-side check for a selected provider. The registry independently resolves each edge with semver. */
export function satisfiesExtensionVersion(installed: string, range: string): boolean {
  if (!release.test(installed) || !dependencyVersionPattern.test(range)) return false;
  const [major, minor, patch] = installed.split('.').map(Number) as [number, number, number];
  return range.split(' ').every((term) => {
    const operator = term.match(/^[^0-9]*/u)![0];
    const [x, y, z] = term.slice(operator.length).split('.').map(Number) as [number, number, number];
    const delta = major - x || minor - y || patch - z;
    switch (operator) {
      case '>':
        return delta > 0;
      case '>=':
        return delta >= 0;
      case '<':
        return delta < 0;
      case '<=':
        return delta <= 0;
      case '~':
        return delta >= 0 && major === x && minor === y;
      case '^':
        return delta >= 0 && major === x && (x !== 0 || (minor === y && (y !== 0 || patch === z)));
      default:
        return delta === 0;
    }
  });
}
