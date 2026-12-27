import {
  Box3,
  type BufferGeometry,
  InstancedMesh,
  Line,
  LoadingManager,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Points,
  PointsMaterial,
  SkinnedMesh,
  Texture,
  TextureLoader,
  Vector3,
  type AnimationClip,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { checkPly, checkStl, embeddedViews, imageSource, maxBytes, ModelIssue } from './admission';
import { jointTracks } from './joint-tracks';

export type Model = { root: Object3D; clips: AnimationClip[]; gltfScene?: true };

function drawables(root: Object3D) {
  const geometry = new Set<BufferGeometry>();
  const materials = new Set<Material>();
  const textures = new Set<Texture>();
  const meshes = new Map<Mesh, Material | Material[]>();
  let vertices = 0;
  let triangles = 0;
  let bones = 0;
  root.traverse((node) => {
    if ('isBone' in node && node.isBone) bones++;
    if (!(node instanceof Mesh || node instanceof Line || node instanceof Points)) return;
    const g = node.geometry;
    geometry.add(g);
    const count = g.getAttribute('position')?.count ?? 0;
    const copies = node instanceof InstancedMesh ? node.count : 1;
    vertices += count * copies;
    if (node instanceof Mesh) {
      triangles += Math.floor((g.index?.count ?? count) / 3) * copies;
      meshes.set(node, node.material);
    }
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material);
  });
  for (const material of materials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
  }
  return { geometry, materials, textures, meshes, vertices, triangles, bones };
}

export function disposeModel(root: Object3D) {
  const { geometry, textures, materials, meshes } = drawables(root);
  for (const mesh of meshes.keys()) {
    if (mesh instanceof SkinnedMesh) mesh.skeleton?.dispose();
    if (mesh instanceof InstancedMesh) mesh.dispose();
  }
  for (const item of [...geometry, ...textures, ...materials]) item.dispose();
}

export function inspectModel({ root, clips, gltfScene }: Model) {
  const { textures, meshes, vertices, triangles, bones, materials } = drawables(root);
  if (!vertices || !Number.isFinite(vertices)) throw new ModelIssue('invalid');
  if (vertices > 6_000_000 || triangles > 3_000_000 || meshes.size > 4096 || bones > 2048)
    throw new ModelIssue('limit');
  let pixels = 0;
  for (const texture of textures) {
    const image = texture.image as { width?: number; height?: number } | undefined;
    pixels += (image?.width ?? 0) * (image?.height ?? 0);
  }
  if (pixels > 48_000_000) throw new ModelIssue('limit');
  const bounds = new Box3().setFromObject(root, true);
  const size = bounds.getSize(new Vector3());
  if (bounds.isEmpty() || !Number.isFinite(size.length()) || !size.length()) throw new ModelIssue('invalid');
  const connection = gltfScene && clips.length ? jointTracks(root, meshes.keys()) : undefined;
  const stats = {
    gltfScene,
    meshes: meshes.size,
    triangles,
    vertices,
    bones,
    materials: materials.size,
    textures: textures.size,
    dimensions: size.toArray(),
    clips: clips.map((clip) => ({ name: clip.name, duration: clip.duration, joints: connection?.(clip) })),
  };
  return { bounds, meshes, stats };
}

async function gltf(bytes: ArrayBuffer): Promise<Model> {
  const blobs = new Set<string>();
  let failed = false;
  const manager = new LoadingManager().setURLModifier((url) => {
    const src = imageSource(url);
    if (src.startsWith('blob:')) blobs.add(src);
    return src;
  });
  manager.onError = () => {
    failed = true;
  };
  const loader = new GLTFLoader(manager);
  loader.register((parser) => {
    const loadBufferView = embeddedViews(parser.json);
    // Use the browser's image pipeline. Fetching data and blob URLs as ImageBitmaps would require
    // expanding the Website's connection policy, even for completely local assets.
    parser.textureLoader = new TextureLoader(manager);
    return { name: 'REZICS_local_buffers', loadBufferView };
  });
  try {
    const result = await loader.parseAsync(bytes, '');
    if (failed) {
      disposeModel(result.scene);
      throw new ModelIssue('invalid');
    }
    return {
      root: result.scene,
      gltfScene: true,
      clips: result.animations.filter((clip) => Number.isFinite(clip.duration) && clip.duration > 0),
    };
  } finally {
    for (const url of blobs) URL.revokeObjectURL(url);
  }
}

export async function readModel(file: File, signal?: AbortSignal): Promise<Model> {
  if (file.size > maxBytes) throw new ModelIssue('limit');
  const bytes = await file.arrayBuffer();
  signal?.throwIfAborted();
  const extension = file.name.split('.').at(-1)?.toLowerCase();
  if (extension === 'glb' || extension === 'gltf') return gltf(bytes);
  if (extension === 'obj') {
    // No material libraries or sibling files are requested.
    const text = new TextDecoder().decode(bytes);
    let corners = 0;
    for (const [line] of text.matchAll(/^[ \t]*f[ \t]+[^\r\n]+/gm)) {
      const fan = line.trim().split(/\s+/).length - 3;
      if (fan < 1) throw new ModelIssue('invalid');
      corners += fan * 3;
      if (corners > 3_000_000) throw new ModelIssue('limit');
    }
    return { root: new OBJLoader().parse(text), clips: [] };
  }
  if (extension !== 'ply' && extension !== 'stl') throw new ModelIssue('encoding');
  if (extension === 'stl') checkStl(bytes);
  const faces = extension === 'ply' ? checkPly(bytes) : undefined;
  const geometry = extension === 'ply' ? new PLYLoader().parse(bytes) : new STLLoader().parse(bytes);
  const colors = { vertexColors: geometry.hasAttribute('color') };
  if (faces === 0) {
    return {
      root: new Points(geometry, new PointsMaterial({ ...colors, size: 2, sizeAttenuation: false })),
      clips: [],
    };
  }
  if (faces && !geometry.index && geometry.getAttribute('position').count < faces * 3) throw new ModelIssue('invalid');
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  return { root: new Mesh(geometry, new MeshStandardMaterial(colors)), clips: [] };
}
