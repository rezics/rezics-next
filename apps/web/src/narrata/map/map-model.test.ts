import { expect, test } from 'bun:test';
import { createMapModel, mapPositions, nodeDetails } from './map-model';

test('publication layout retains local spacing while bringing boundary nodes into view', () => {
  const clusterOffset = 2 ** 26;
  const positions = mapPositions(
    [
      { id: 'entry', x: 0, y: 0, title: 'Entry' },
      { id: 'next', x: 32, y: 64, title: 'Next chapter' },
      { id: 'boundary', x: clusterOffset, y: -clusterOffset, title: 'Connected group', status: 'boundary' },
    ],
    'publication',
  );
  expect(positions.get('entry')).toEqual({ x: 0, y: 320 });
  expect(positions.get('next')).toEqual({ x: 234, y: 452 });
  expect(positions.get('boundary')).toEqual({ x: 554, y: 0 });
});

test('details derive choices and connections only from the current graph', () => {
  const model = createMapModel(
    [
      { id: 'entry', x: 0, y: 0, title: 'Entry', choices: [{ id: 'current', label: 'Go on', status: 'available' }] },
      { id: 'visited', x: 1, y: 0, title: 'Visited chapter', status: 'visited' },
    ],
    [
      { id: 'taken', source: 'entry', target: 'visited', label: 'Follow the bell', taken: true },
      { id: 'not-present', source: 'entry', target: 'unrevealed', label: 'Another route' },
    ],
  );
  expect(model.connections.map((edge) => edge.id)).toEqual(['taken']);
  expect(nodeDetails('entry', model)).toMatchObject({
    choices: [
      { id: 'current', label: 'Go on', status: 'available' },
      { id: 'taken', label: 'Follow the bell', target: 'visited', status: 'taken' },
    ],
    adjacent: [{ id: 'visited' }],
  });
  expect(nodeDetails('unrevealed', model)).toBeNull();
});
