export const forbidden =
  /^(?:auth|private|builtin|cache|export|credentials?|secrets?|tokens?|sessions?|password|login)$/iu;
export const customModels = /^config\/yes_steve_model\/custom\//iu;

/** Paths are relative to the game folder or to a pack's override root. */
export function isPrivateYsmPath(path: string, directory = false) {
  if (!/^config[ .]*[\\/]/iu.test(path)) return false;
  const [root, mod, section, ...parts] = path.split(/[\\/]/u).map((part) => part.replace(/[ .]+$/u, '').toLowerCase());
  if (root !== 'config' || !mod) return false;
  if (mod !== 'yes_steve_model') {
    return /^yes_steve_model(?:-(?:client|common|server))?\.(?:json5?|toml|cfg|properties|ini|ya?ml)(?:\.|$)/u.test(
      mod,
    );
  }
  if (section === undefined) return !directory;
  if (section !== 'custom') return true;
  if (!parts.length) return !directory;
  return parts.some((part, index) => {
    if (!part || part.startsWith('.')) return true;
    if (!directory && index === parts.length - 1 && /\.(?:ysm|zip)(?:\.disabled)?$/u.test(part)) return false;
    const stem = part.split(/[._-]/u, 1)[0]!;
    return forbidden.test(stem) || stem === 'settings';
  });
}
