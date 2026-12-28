import type { View } from '@rezics/composition';

/** The view a `SubjectList` previews, by the property it lists. A list of any other property belongs to no view. */
const LIST_VIEWS: Readonly<Record<string, View>> = {
  'schema:exampleOfWork': 'editions',
  'schema:workExample': 'editions',
  'rezics:representativeEdition': 'editions',
  'schema:isPartOf': 'contents',
  'rezics:chapter': 'contents',
  'schema:track': 'contents',
  'wdt:P361': 'contents',
  'wdt:P179': 'contents',
  'schema:author': 'works',
  'schema:illustrator': 'works',
  'schema:director': 'works',
  'schema:musicBy': 'works',
  'schema:publisher': 'works',
  'schema:productionCompany': 'works',
  'wdt:P178': 'works',
  'schema:genre': 'works',
  'schema:contributor': 'credits',
  'wdt:P725': 'characters',
  'wdt:P161': 'characters',
  'schema:maintainer': 'works',
  'schema:character': 'appearances',
};

/** The view a list property previews, when it previews one. */
export function listView(property: unknown): View | undefined {
  return typeof property === 'string' && Object.hasOwn(LIST_VIEWS, property) ? LIST_VIEWS[property] : undefined;
}
