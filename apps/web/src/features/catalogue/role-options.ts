const choices = {
  'rezics:musicUse': [
    'opening',
    'ending',
    'theme',
    'insert',
    'background',
    'soundtrack',
    'image',
    'character',
    'promo',
    'sample',
  ],
  'rezics:workUse': ['depiction', 'excerpt', 'sample', 'quotation', 'reference', 'adaptation', 'tribute'],
  'rezics:galleryVideoPurpose': [
    'trailer',
    'mv',
    'opening',
    'ending',
    'promo',
    'clip',
    'teaser',
    'gameplay',
    'demo',
    'tutorial',
    'showcase',
    'interview',
    'behind_the_scenes',
    'performance',
  ],
  'rezics:videoForm': ['video', 'standalone'],
  'rezics:watchStatus': ['official', 'unofficial'],
} as const;

export function roleOptions(id: string) {
  return Object.hasOwn(choices, id) ? choices[id as keyof typeof choices] : undefined;
}

export function creditField(property: string) {
  if (property === 'wdt:P3831') return 'subject_credit_role';
  if (property === 'wdt:P1932') return 'subject_credit_named';
}

/** Display order only. The authoring and command order stay intact. */
export function roleFirst<T extends { property: { id: string } }>(parts: readonly T[]) {
  return parts.toSorted((a, b) => Number(b.property.id === 'wdt:P3831') - Number(a.property.id === 'wdt:P3831'));
}
