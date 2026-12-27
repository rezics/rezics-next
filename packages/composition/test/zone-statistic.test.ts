import { expect, test } from 'bun:test';
import {
  planReads,
  platformRegistry,
  selectListPage,
  walkStructuralContent,
  zoneStatisticSource,
  type CompositionDocument,
} from '../src/index.ts';

const list = (id: string, label: string) => ({
  type: 'TypeList',
  props: { id, title: id, statisticLabel: { en: label }, types: ['schema:Book'], sort: 'name', limit: 6 },
});

test('only the first visible, labeled Zone list owns the count even when several nodes share one read', () => {
  const active = list('works', 'Books');
  const games = list('games', 'Games');
  games.props.types = ['schema:VideoGame'];
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      { type: 'Slot', props: { id: 'private', name: 'personal', children: [list('personal', 'Shelf')] } },
      list('empty', ' '),
      {
        type: 'ListTabs',
        props: { id: 'tabs', title: 'Browse', active: 'works', children: [games, active] },
      },
      list('later', 'Picks'),
    ],
  };
  const plan = planReads(platformRegistry, document, { subject: null });
  const nodes = [...walkStructuralContent(platformRegistry, document.content)];
  expect(Object.keys(plan.reads)).toHaveLength(1);
  expect(zoneStatisticSource(nodes, plan)?.node).toBe(active);
  const selected = selectListPage(document, { tabs: { tabs: 'games' } });
  expect(zoneStatisticSource(nodes, planReads(platformRegistry, selected, { subject: null }))?.node).toBe(games);
  active.props.statisticLabel.en = '';
  expect(zoneStatisticSource(nodes, plan)?.node.props.id).toBe('later');
  expect(zoneStatisticSource([], plan)).toBeUndefined();
});
