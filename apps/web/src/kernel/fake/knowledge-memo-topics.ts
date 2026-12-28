import { isRecord } from './languages';
import { knowledgeCreateSubject } from './knowledge-create-entry';

const first = '0192f3a0-6c1e-7b2a-9d4e-000000001111';
const second = '0192f3a0-6c1e-7b2a-9d4e-000000002222';

type Entry = {
  memoId: string;
  versionId: string;
  deletedAt: string | null;
  revisions: { subjectIds: (string | null)[] }[];
};

export class MemoTopics {
  private withdrawn = false;
  private corrected = false;

  constructor(private readonly items: Entry[]) {
    items[0]!.revisions[0]!.subjectIds = [first, second, null];
    items[1]!.revisions[0]!.subjectIds = [first];
    items[2]!.revisions[0]!.subjectIds = [second];
    items[1026]!.revisions[0]!.subjectIds = [first];
  }

  detail(item: Entry, saved: (string | null)[], historical: boolean) {
    if (item === this.items[1]) this.corrected = true;
    const subjectIds = saved.map((id) => (this.withdrawn && id === second ? null : id));
    if (historical) return { subjectIds };
    return {
      subjectIds,
      subjectSearch: subjectIds.map(
        (id, i) =>
          id && {
            terminalId: id,
            proof: item.versionId + '.' + i,
          },
      ),
    };
  }

  subject(input: unknown, continued: boolean) {
    if (!isRecord(input)) return;
    const { memoId, versionId, slot, proof } = input;
    const item = this.items.find((row) => row.memoId === memoId);
    if (
      !item ||
      item.deletedAt ||
      item.versionId !== versionId ||
      typeof slot !== 'number' ||
      proof !== item.versionId + '.' + slot
    )
      return;
    const id = item.revisions[0]!.subjectIds[slot];
    if (id === second && continued) this.withdrawn = true;
    return id === second && this.withdrawn ? null : id;
  }

  previews(ids: string[]) {
    const { type, cover } = knowledgeCreateSubject;
    return ids.flatMap((original) => {
      if (original !== first && (original !== second || this.withdrawn)) return [];
      const value = this.corrected && original === first ? 'The Tidal Atlas of Cornwall' : 'The Tidal Atlas';
      return [
        { original, summary: { id: original, types: [type], label: { value, language: 'en' }, cover }, artwork: [] },
      ];
    });
  }
}
