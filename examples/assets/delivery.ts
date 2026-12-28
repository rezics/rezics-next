import { captureProject, compareProjects } from '../../packages/distribution/src/project.ts';
import { intakeLimits, type AssetIntake, type IntakeFile } from '../../packages/distribution/src/intake.ts';

export async function compareDelivery(approved: unknown, current: AssetIntake) {
  const before = await captureProject({ local: approved });
  if (before.local!.length > intakeLimits.files) throw new Error('Choose one approved intake selection.');
  const after = await captureProject({ local: current });
  const paths = new Map<string, string[]>();
  for (const file of before.local!) {
    const key = file.sha256 + '-' + file.size;
    const matches = paths.get(key) ?? [];
    matches.push(file.path);
    paths.set(key, matches);
  }
  return {
    ...compareProjects(before, after),
    // Keep every candidate for duplicate bytes. A path change alone cannot identify a swap.
    matches: after.local!.map(({ path, size, sha256 }) => ({
      path,
      approvedPaths: paths.get(sha256 + '-' + size) ?? [],
    })),
  };
}

// Binary STL stores three little-endian vertices after each face normal. Leave units unknown.
export function compareStl(files: IntakeFile[]) {
  if (files.length !== 2) throw new Error('Choose two binary STL files in reference, candidate order.');
  const dimensions = files.map(({ path, bytes }) => {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    if (!/\.stl$/i.test(path) || bytes.length <= 84 || bytes.length !== 84 + view.getUint32(80, true) * 50)
      throw new Error('Choose a nonempty binary STL.');
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let face = 84; face < bytes.length; face += 50) {
      for (let coordinate = 0; coordinate < 9; coordinate++) {
        const axis = coordinate % 3;
        const value = view.getFloat32(face + 12 + coordinate * 4, true);
        if (!Number.isFinite(value)) throw new Error('Invalid STL vertex.');
        min[axis] = Math.min(min[axis]!, value);
        max[axis] = Math.max(max[axis]!, value);
      }
    }
    return { path, xyz: max.map((end, axis) => end - min[axis]!) };
  });
  const ratios = dimensions[0]!.xyz.map((extent, axis) => (extent ? dimensions[1]!.xyz[axis]! / extent : null));
  return { dimensions, ratios };
}
