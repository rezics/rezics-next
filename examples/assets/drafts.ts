// Export the same fictitious lighting kit as the Website stories, using native subject.create bodies.
// The fixture IDs identify relationships within this example only. No request is sent.
import { bundledRelease, bundledDigest } from '@rezics/definitions/bundled';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { gameSubjects, gameSubjectMap } from '../../apps/web/src/kernel/fixtures/game-showcase.ts';

type Row = (typeof gameSubjects)[number]['statements'][string][number];
const snak = ({ property, value }: Pick<Row, 'property' | 'value'>) => ({ property: { id: property.id }, value });

const records = gameSubjects.filter(({ type }) =>
  [
    'rezics:CreativeAsset',
    'rezics:AssetVersion',
    'rezics:Package',
    'rezics:PackageRelease',
    'rezics:GameElement',
    'schema:MediaObject',
  ].includes(type),
);
for (const { id, type, labels, descriptions, statements } of records) {
  // Images need separate Content claims on the real destination after creation.
  const item = {
    type,
    labels,
    descriptions,
    statements: Object.fromEntries(
      Object.entries(statements)
        .filter(([property]) => bundledRelease.properties[property]?.datatype !== 'media')
        .map(([property, rows]) => [
          property,
          rows.map((row) => ({
            ...snak(row),
            qualifiers: row.qualifiers.map(snak),
            references: row.references.map(({ parts }) => ({ parts: parts.map(snak) })),
          })),
        ]),
    ),
  };
  const { violations, targets } = checkSubjectInput(item, bundledRelease);
  if (violations.length) throw new Error(`${id} ${JSON.stringify(violations)}`);
  const bindings = targets.map(({ id, targets, pointer }) => {
    const target = gameSubjectMap.get(id);
    if (
      !target ||
      !targets.some((base) => target.type === base || bundledRelease.types[target.type]?.bases.includes(base))
    )
      throw new Error(`Unresolved target at ${pointer}`);
    return { pointer, id, type: target.type, labels: target.labels };
  });
  console.log(JSON.stringify({ fixture: id, release: bundledDigest, bindings, item }));
}
