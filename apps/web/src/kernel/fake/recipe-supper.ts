import { catalogueExamples } from './catalogue-showcase';

let revised = false;
export function reviseSupper() {
  revised = true;
  return () => {
    revised = false;
  };
}

function supper(updated: boolean) {
  const { id, fact, item, snak, synopsis, routes } = catalogueExamples(
    '01965781',
    'Market supper',
    'https://supper.example/menu',
  );
  const gram = 'http://www.wikidata.org/entity/Q41803';
  const portion = (food: number, n: number, amount: string, section: string, unit = gram) =>
    fact('wdt:P186', id(food), [
      snak('schema:position', String(n)),
      snak('rezics:listSection', { language: 'en', text: section }),
      snak('wdt:P1114', { amount, unit }),
    ]);
  const servings = fact('schema:recipeYield', { amount: '+3', unit: '1' });
  const steps = [
    'Combine the lentils and stock.',
    'Stir the soup.',
    'Fold in the diced carrots.',
    'Stir the soup.',
    'Divide between bowls.',
  ];
  if (updated) steps.splice(1, 0, 'Set aside a ladle of stock.');
  const soup = item(1, 'schema:Recipe', 'Lentil soup', [
    servings,
    portion(3, 1, '+200', 'Rinsed'),
    portion(4, 2, '+90', 'Diced'),
    portion(5, 3, '+3', 'Stock', 'urn:unit:ladle'),
    synopsis(
      updated ? 21 : 20,
      steps.join('\n'),
      'schema:recipeInstructions',
      steps.map((_, i) => 'soup-' + i),
    ),
  ]);
  soup.revision = updated ? 44 : 43;
  const tart = item(2, 'schema:Recipe', 'Carrot tart', [
    fact('schema:recipeYield', { amount: '+4', unit: '1' }),
    portion(4, 1, '+100', 'Filling'),
    portion(4, 2, '+0.05', 'Topping', 'http://www.wikidata.org/entity/Q11570'),
    portion(6, 3, '+1', 'Base', '1'),
    synopsis(
      22,
      'Place the pastry on a tray.\nSpread the filling over the pastry.\nArrange the carrot ribbons on top.',
      'schema:recipeInstructions',
      ['tray', 'filling', 'ribbons'],
    ),
  ]);
  const items = [
    soup,
    tart,
    ...['Lentils', 'Carrots', 'Vegetable stock', 'Pastry'].map((label, i) => item(i + 3, 'wd:Q2095', label)),
  ];
  return { soup, tart, routes: routes({ items, cover: () => null, active: () => revised === updated }) };
}
export const menu = supper(false);
export const routes = [...menu.routes, ...supper(true).routes];
