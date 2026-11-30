import type { CollectionBrowseRecord } from '../../../library/collection-browser';
import { subjectOf } from '../../../library/reads';
import memberPage from '../../../kernel/recorded/library-collection-members.json';
import recording from '../../../kernel/recorded/library-collection.json';

export function recordedBrowseCollection(): CollectionBrowseRecord {
  return {
    ...recording.collection,
    presentationKindSource: 'mixed',
    visibility: 'public',
    curator: recording.collection.curator,
    preview: { state: 'loaded', members: memberPage.members.map((member) => subjectOf(member.subject)!) },
  };
}
