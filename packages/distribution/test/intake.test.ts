import { expect, test } from 'bun:test';
import { catalogueFileSources } from '../src/catalogue-files.ts';
import { draftAssetIntake } from '../src/intake.ts';

const pixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);
const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
const model = {
  asset: { version: '2.0' },
  accessors: [{ count: 3, type: 'VEC3', componentType: 5126 }],
  materials: [{ pbrMetallicRoughness: { baseColorTexture: { index: 0 } }, normalTexture: { index: 1 } }],
  textures: [{ source: 0 }, { source: 1 }],
  images: [{ uri: '../art/map%20a.png' }, { uri: 'https://assets.example/a.png?private=value' }],
  meshes: [
    {
      primitives: [
        { attributes: { POSITION: 0 }, material: 0 },
        { attributes: { POSITION: 0 }, mode: 5, material: 0 },
      ],
    },
  ],
};
test('resolve selected textures only and keep identical bytes distinct across creative works', async () => {
  const report = await draftAssetIntake(
    [
      { path: 'art/map a.png', bytes: pixel },
      { path: 'map a.png', bytes: pixel },
      { path: 'models/test.gltf', bytes: encode(model) },
    ],
    { pack: 'Demo', version: '2.0', publicBase: 'https://assets.example/releases/' },
  );
  expect(report.duplicates).toMatchObject([{ size: pixel.length, paths: ['art/map a.png', 'map a.png'] }]);
  const [texture, art, modelFile] = report.files;
  expect(texture.versionId).not.toBe(art.versionId);
  const statements = (id: unknown) => report.records.find((r) => r.id === id)!.item.statements;
  const revision = statements(modelFile.versionId);
  expect(revision['rezics:vertexCount'][0].value.content).toEqual({ amount: '+3', unit: '1' });
  expect(revision['rezics:triangleCount'][0].value.content).toEqual({ amount: '+2', unit: '1' });
  expect(revision['rezics:usesMaterial']).toHaveLength(1);
  const material = statements(revision['rezics:usesMaterial'][0].value.content);
  expect(material['rezics:usesTexture'].map((t) => t.value.content)).toEqual([texture.versionId]);
  expect(statements(texture.versionId)['rezics:pixelWidth'][0].value.content).toEqual({
    amount: '+1',
    unit: 'https://rezics.com/vocab/pixel',
  });
  expect(report.issues).toEqual([{ path: 'models/test.gltf', pointer: '/images/1/uri', reason: 'outside' }]);
  expect(JSON.stringify(report)).not.toContain('private=value');
  expect(catalogueFileSources('schema:MediaObject', Object.values(statements(texture.fileId)).flat())).toMatchObject([
    {
      url: 'https://assets.example/releases/art/map%20a.png',
      status: 'complete',
      sha256: texture.sha256,
      size: texture.size,
    },
  ]);
  expect(report.records.at(-1)?.item.statements['rezics:includesAsset']).toHaveLength(3);
});

test('GLB lengths and selected buffer sizes must agree before creating file edges', async () => {
  const doc = encode({
    ...model,
    extensionsUsed: ['KHR_lights_punctual'],
    buffers: [{ uri: 'positions.bin', byteLength: 36 }],
  });
  const length = Math.ceil(doc.length / 4) * 4;
  const bytes = Buffer.alloc(length + 20, 32);
  for (const [index, value] of [0x46546c67, 2, bytes.length, length, 0x4e4f534a].entries())
    bytes.writeUInt32LE(value, index * 4);
  bytes.set(doc, 20);
  const intake = (size: number) =>
    draftAssetIntake(
      [
        { path: 'mesh.glb', bytes },
        { path: 'positions.bin', bytes: new Uint8Array(size) },
      ],
      { version: '1' },
    );
  const { records, files, issues } = await intake(36);
  expect(issues).toContainEqual({
    path: 'mesh.glb',
    pointer: '/extensionsUsed/0',
    reason: 'extension',
    extension: 'KHR_lights_punctual',
  });
  const revision = records.find((r) => r.id === files[0].versionId)!;
  expect(revision.item.statements['rezics:hasFile'].map((x) => x.value.content)).toEqual(files.map((f) => f.fileId));
  await expect(intake(35)).rejects.toThrow();
  bytes.writeUInt32LE(length + 4, 12);
  await expect(intake(36)).rejects.toThrow();
});
