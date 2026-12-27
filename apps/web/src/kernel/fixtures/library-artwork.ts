import type { SubjectRead } from '@rezics/client';
import { coverSrc } from '../../media/cover-src';
import prince from '../recorded/subject.json';

type Cover = NonNullable<SubjectRead['summary']>['cover'];

function illustration(index: number, thumbhash: string, color: string): Cover {
  const media = `0193c100-0006-7000-8000-${String(index).padStart(12, '0')}`;
  return {
    media,
    width: 320,
    height: 448,
    placeholder: { thumbhash, color },
    variants: [{ format: 'webp', width: 320 }],
    focalPoint: null,
    credit: {
      rightsHolder: 'REZICS preview artwork',
      license: 'Unspecified',
      obligations: [],
      via: { name: 'Library illustration', url: coverSrc(media, 'webp', 320) },
    },
  };
}

// Light paper, dark silhouettes and printed titles expose cropping and command contrast on the mixed shelf.
const bySubject = new Map<string, Cover>([
  ['01a17a3b-6b89-748f-a486-33c354ef3c9a', illustration(1, 'YQgWLQiIh494eIeId4eHh2h/dfU3', '#f2e2c1')],
  ['01a17a3b-6bd9-706f-b395-987536454933', illustration(2, 'WzoONQa4qH90d4hol4anuNl/mv2n', '#ffa41e')],
  ['01a17a3b-6bc3-764f-8727-7872d197bd93', illustration(3, '2XgGDQSXdpdpefe3Sodamfe8f6kI', '#963953')],
  ['01a17a3b-6bab-705b-935e-d6dc0cacd82d', illustration(4, 'UAgKJQwnaIx2B6g3p3qXiCeKcJII', '#093731')],
  ['0192f3a0-6c1e-7b2a-9d4e-000000002201', illustration(5, 'lfcNFQZniYl3B3i2d3hIeGdwcgh4', '#1c264d')],
  ['0192f3a0-6c1e-7b2a-9d4e-000000002202', illustration(6, 'UTgGFQQGWop2VqlmdnEZWQaDcyEI', '#811d12')],
]);

export function shelfArtwork(subjectId: string) {
  if (subjectId === prince.summary.id) return prince.summary.cover;
  return bySubject.get(subjectId) ?? null;
}
