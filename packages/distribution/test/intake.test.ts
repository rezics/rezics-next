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

const extension = 'KHR_materials_variants';
const variants = {
  asset: model.asset,
  accessors: model.accessors,
  extensionsUsed: [extension],
  extensions: { [extension]: { variants: [{ name: 'Blue' }, { name: 'Blue' }] } },
  materials: [{ name: 'Fabric' }, { name: 'Fabric', normalTexture: { index: 0 } }],
  textures: [{ source: 0 }],
  images: [{ uri: 'fabric.png' }],
};
const primitive = { attributes: { POSITION: 0 }, material: 0 };
const mappings = (...rows: unknown[]) => ({ [extension]: { mappings: rows } });
const readVariants = (meshes: unknown[], fields = {}) =>
  draftAssetIntake(
    [
      { path: 'model.gltf', bytes: encode({ ...variants, meshes, ...fields }) },
      { path: 'fabric.png', bytes: pixel },
    ],
    { version: '1' },
  );

test('material variants keep sparse primitive assignments, duplicate names and shared resources', async () => {
  const { files, records, issues } = await readVariants(
    [
      {
        primitives: [
          { ...primitive, extensions: mappings({ material: 0, variants: [0] }, { material: 1, variants: [1] }) },
          { ...primitive, extensions: mappings({ material: 1, variants: [0, 1] }) },
        ],
      },
      {
        primitives: [
          primitive,
          { attributes: primitive.attributes, extensions: mappings({ material: 1, variants: [0] }) },
        ],
      },
    ],
    { extensionsUsed: [extension, 'EXT_other'], extensionsRequired: [extension] },
  );
  expect(issues).toEqual([
    { path: 'model.gltf', pointer: '/extensionsUsed/1', reason: 'extension', extension: 'EXT_other' },
  ]);
  const [texture, model] = files;
  const version = records.find((r) => r.id === model.versionId)!;
  const choices = records.filter((r) => r.item.statements['rezics:variantOf']);
  const material = (i: number) =>
    records.find((r) => r.item.type === 'rezics:AssetVersion' && r.source?.pointer === '/materials/' + i)!;
  expect(material(1).item.statements['rezics:usesTexture'][0].value.content).toEqual(texture.versionId);
  expect(version.item.statements['rezics:materialCount'][0].value.content).toEqual({ amount: '+2', unit: '1' });
  expect(choices).toHaveLength(2);
  expect(choices[0].id).not.toEqual(choices[1].id);
  for (const [index, { source, item }] of choices.entries()) {
    expect(source?.pointer).toBe('/extensions/' + extension + '/variants/' + index);
    expect(item.labels.en).toStartWith('Blue');
    expect(item.type).toBe('rezics:CreativeAsset');
    expect(item.statements['rezics:hasFile']).toBeUndefined();
    expect(item.statements['rezics:variantOf']).toMatchObject([
      {
        value: { content: version.id },
        qualifiers: [{ property: { id: 'schema:position' }, value: { content: String(index + 1) } }],
      },
    ]);
  }
  // Unmapped primitives retain the core assignment or the glTF default when no material was declared.
  const assignments = (r: typeof version) =>
    r.item.statements['rezics:usesMaterial'].flatMap(({ value, qualifiers }) =>
      qualifiers!.map((q) => [q.property.id, q.value.content, value.content]),
    );
  const at = (address: string, index: number) => ['rezics:meshPrimitive', address, material(index).id];
  expect(assignments(version)).toEqual([at('0/0', 0), at('0/1', 0), at('1/0', 0)]);
  expect(assignments(choices[0])).toEqual([at('0/0', 0), at('0/1', 1), at('1/1', 1)]);
  expect(assignments(choices[1])).toEqual([at('0/0', 1), at('0/1', 1)]);
});

test('material variant references must be declared, in range and unique across each primitive', async () => {
  const read = (extensions: unknown, fields = {}) =>
    readVariants([{ primitives: [{ ...primitive, extensions }] }], fields);
  const valid = mappings({ material: 1, variants: [1] });
  for (const fields of [
    { extensionsUsed: [] },
    { extensions: {} },
    { extensions: { [extension]: { variants: [] } } },
    { extensions: { [extension]: { variants: [{ name: 'A' }, {}] } } },
    { extensions: { [extension]: { variants: [{ name: 'A' }, { name: 'A\u2028B' }] } } },
    { extensions: { [extension]: { variants: Array(97).fill({ name: 'A' }) } } },
  ])
    await expect(read(valid, fields)).rejects.toThrow();
  for (const extensions of [
    mappings(),
    mappings({ material: 0, variants: [] }),
    mappings({ material: 2, variants: [0] }),
    mappings({ material: 0, variants: [2] }),
    mappings({ material: 0, variants: [1, 1] }),
    mappings({ material: 0, variants: [1] }, { material: 1, variants: [1] }),
  ])
    await expect(read(extensions)).rejects.toThrow();
});

test('material assignments pack full primitive pairs and reject excess native receipt size', async () => {
  const read = (count: number) => readVariants([{ primitives: Array(count).fill(primitive) }]);
  const { files, records } = await read(384);
  const links = records.find((r) => r.id === files[1].versionId)!.item.statements['rezics:usesMaterial'];
  expect(links).toHaveLength(24);
  expect(links.at(-1)!.qualifiers?.at(-1)?.value.content).toBe('0/383');
  await expect(read(512)).rejects.toThrow('Too many material assignments');
});
