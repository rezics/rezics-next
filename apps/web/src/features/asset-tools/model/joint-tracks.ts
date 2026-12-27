import { SkinnedMesh, type AnimationClip, type Mesh, type Object3D, type Skeleton } from 'three';

type Connection = 'direct' | 'none' | 'unbound' | 'unknown';

/** Resolve clip targets from the loaded bindings without sampling motion. */
export function jointTracks(root: Object3D, meshes: Iterable<Mesh>): (clip: AnimationClip) => Connection {
  const skins = new Set<Skeleton>();
  let incomplete = false;
  for (const mesh of meshes) {
    if (!(mesh instanceof SkinnedMesh) || !mesh.skeleton) continue;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
    if (
      !mesh.skeleton.bones.length ||
      !position?.count ||
      skinIndex?.count !== position.count ||
      skinWeight?.count !== position.count ||
      skinIndex.itemSize !== 4 ||
      skinWeight.itemSize !== 4
    ) {
      incomplete = true;
      continue;
    }
    skins.add(mesh.skeleton);
  }
  if (!skins.size) return () => (incomplete ? 'unknown' : 'unbound');

  const unseenJoints = new Set<Object3D>();
  for (const skin of skins) for (const joint of skin.bones) unseenJoints.add(joint);

  // Match complete GLTFLoader track keys. Three binds by name or UUID. Collisions are ambiguous.
  const targets = new Map<string, Connection>();
  function register(key: string, connection: Connection) {
    targets.set(key, targets.has(key) ? 'unknown' : connection);
  }
  root.traverse((node) => {
    const connection = unseenJoints.delete(node) ? 'direct' : 'none';
    const keys = node.name && node.name !== node.uuid ? [node.name, node.uuid] : [node.uuid];
    for (const key of keys) {
      register(key + '.position', connection);
      register(key + '.quaternion', connection);
      register(key + '.scale', connection);
      if ('morphTargetInfluences' in node && node.morphTargetInfluences)
        register(key + '.morphTargetInfluences', 'none');
    }
  });
  // A clip can target a node outside the default scene. Only a resolved track confirms a direct link.
  return (clip) => {
    let unresolved = incomplete || unseenJoints.size > 0 || !clip.tracks.length;
    for (const track of clip.tracks) {
      const target = targets.get(track.name);
      if (target === 'direct') return 'direct';
      if (target !== 'none') unresolved = true;
    }
    return unresolved ? 'unknown' : 'none';
  };
}
