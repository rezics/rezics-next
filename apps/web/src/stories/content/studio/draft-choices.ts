import type { DraftChoices } from '../../../studio/native-draft-composer';

const id = (n: number) => '00000000-0000-8000-8000-' + String(n).padStart(12, '0');
const harbour = { realmId: id(7), title: 'Harbour letters', address: 'harbour' };
const fiction = { realmId: id(9), title: 'Fiction', address: 'fiction' };

export const draftChoices: DraftChoices = {
  realms: {
    async page(_viewer, cursor) {
      return cursor
        ? { realms: [fiction], next: null }
        : {
            realms: [
              harbour,
              { realmId: id(8), title: 'Coastal readers', address: null },
              { realmId: id(10), title: 'Coastal readers', address: null },
            ],
            next: 'fiction',
          };
    },
    async find(_viewer, query) {
      return (
        [harbour, fiction].find((item) => item.realmId === query.realmId || item.address === query.address) ?? null
      );
    },
  },
  subjects: async (text) =>
    [
      { id: id(11), title: 'Northern passages', year: 1997, typeLabel: 'Book', cover: null, types: [] },
      { id: id(12), title: 'Northern passages', year: 2019, typeLabel: 'Book', cover: null, types: [] },
    ].filter((item) => item.title.toLowerCase().includes(text.toLowerCase()) || item.id === text),
};
