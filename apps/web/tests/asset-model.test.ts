import { expect, test } from 'bun:test';
import { AnimationClip, AnimationMixer, Bone, QuaternionKeyframeTrack } from 'three';
import { checkStl, embeddedViews, maxBytes } from '../src/features/asset-tools/model/admission';
import { lantern } from '../src/features/asset-tools/model/lantern';
import { disposeModel, inspectModel, readModel } from '../src/features/asset-tools/model/read';
import { localRobot } from '../src/stories/catalogue/files-and-evidence/local-robot';

// Gallery tests cover ordinary media URLs. The viewer must not treat nested model URLs as consent to fetch.
test('embedded buffers are sliced locally and sibling or remote resources are refused', async () => {
  const view = embeddedViews({
    buffers: [{ uri: 'data:application/gltf-buffer;base64,AAECAw==', byteLength: 4 }],
    bufferViews: [{ buffer: 0, byteOffset: 1, byteLength: 2 }],
    images: [{ uri: 'data:image/png;base64,AAAA' }],
  });
  expect(await view(0)).toEqual(new Uint8Array([1, 2]).buffer);
  for (const uri of [
    'lantern.bin',
    '/photo',
    'https://studio.example/model',
    'blob:unknown',
    'data:image/svg+xml;base64,AAAA',
  ]) {
    expect(() => embeddedViews({ images: [{ uri }] })).toThrow('external');
    expect(() => embeddedViews({ buffers: [{ uri, byteLength: 4 }] })).toThrow('external');
  }
});

test('small malformed inputs cannot trigger unbounded model allocations or a cyclic hierarchy', () => {
  expect(() => embeddedViews({ buffers: [{ byteLength: maxBytes + 1 }] })).toThrow('limit');
  expect(() => embeddedViews({ accessors: [{ count: 1e9 }] })).toThrow('limit');
  expect(() => embeddedViews({ nodes: [{ children: [1] }, { children: [0] }] })).toThrow('limit');
  expect(() =>
    embeddedViews({ buffers: [{ byteLength: 10 }], bufferViews: [{ buffer: 0, byteOffset: 9, byteLength: 2 }] }),
  ).toThrow('limit');
  expect(() =>
    embeddedViews({
      accessors: [{ count: 65537 }],
      meshes: [{ primitives: [{}] }],
      nodes: [{ mesh: 0, extensions: { EXT_mesh_gpu_instancing: { attributes: { TRANSLATION: 0 } } } }],
    }),
  ).toThrow('limit');
  const truncated = new ArrayBuffer(84);
  new DataView(truncated).setUint32(80, 0xffff_ffff, true);
  expect(() => checkStl(truncated)).toThrow('invalid');
});

test('glTF, GLB and local geometry share measurements without a graphics context', async () => {
  const triangle = new Float32Array([0, 0, 0, 1, 0, 0, 0, 2, 0]);
  const model = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 2, 0] }],
    bufferViews: [{ buffer: 0, byteLength: triangle.byteLength }],
    buffers: [{ byteLength: triangle.byteLength }],
  };
  const json = JSON.stringify(model);
  const padded = json.padEnd(Math.ceil(json.length / 4) * 4, ' ');
  const glb = new ArrayBuffer(28 + padded.length + triangle.byteLength);
  new Uint32Array(glb, 0, 5).set([0x46546c67, 2, glb.byteLength, padded.length, 0x4e4f534a]);
  new Uint8Array(glb, 20, padded.length).set(new TextEncoder().encode(padded));
  new Uint32Array(glb, 20 + padded.length, 2).set([triangle.byteLength, 0x004e4942]);
  new Float32Array(glb, 28 + padded.length).set(triangle);
  const embedded = {
    ...model,
    buffers: [
      {
        byteLength: triangle.byteLength,
        uri: 'data:application/octet-stream;base64,' + Buffer.from(triangle.buffer).toString('base64'),
      },
    ],
  };
  const stl = new ArrayBuffer(84 + 50);
  new DataView(stl).setUint32(80, 1, true);
  new Float32Array(stl, 96, 9).set(triangle);
  for (const file of [
    new File([glb], 'local.glb'),
    new File([JSON.stringify(embedded)], 'local.gltf'),
    new File(['v 0 0 0\nv 1 0 0\nv 0 2 0\nf 1 2 3\n'], 'local.obj'),
    new File([stl], 'local.stl'),
    new File(
      [
        'ply\nformat ascii 1.0\nelement vertex 3\nproperty float x\nproperty float y\nproperty float z\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0\n1 0 0\n0 2 0\n3 0 1 2\n',
      ],
      'local.ply',
    ),
  ]) {
    const input = await readModel(file);
    expect(inspectModel(input).stats).toMatchObject({ meshes: 1, vertices: 3, triangles: 1, dimensions: [1, 2, 0] });
    disposeModel(input.root);
  }
});

test('the sample lantern has a seekable handle and returns to rest on stop', () => {
  const { root, clips } = lantern();
  const mixer = new AnimationMixer(root);
  const handle = root.getObjectByName('Handle')!;
  const action = mixer.clipAction(clips[0]!).play();
  mixer.update(1);
  expect(handle.rotation.x).toBeCloseTo(0.28);
  action.stop();
  expect(handle.rotation.x).toBeCloseTo(0);
  disposeModel(root);
});

test('a track needs a unique target in the loaded skin, even when another bone has the same name', async () => {
  const model = await readModel(localRobot());
  const elbow = model.root.getObjectByName('Elbow')!;
  const spare = new Bone();
  spare.name = elbow.name;
  model.root.add(spare);
  const clip = (...targets: string[]) =>
    new AnimationClip(
      'Bend',
      1,
      targets.map((target) => new QuaternionKeyframeTrack(target + '.quaternion', [0], [0, 0, 0, 1])),
    );
  const clips = [clip(elbow.name), clip('OutsideScene'), clip(spare.uuid), clip('OutsideScene', elbow.uuid)];
  const { stats } = inspectModel({ ...model, clips });
  expect(stats.clips.map((entry) => entry.joints)).toEqual(['unknown', 'unknown', 'none', 'direct']);
  disposeModel(model.root);
});
