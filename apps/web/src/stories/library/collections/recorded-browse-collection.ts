import type { CollectionBrowseRecord } from '../../../library/collections/directory/collection-browser';
import { collectionStoryMembers } from '../../../kernel/fake/collection-stories';
import { subjectOf } from '../../../library/subject-summary';
import recording from '../../../kernel/recorded/library-collection.json';

export function recordedBrowseCollection(): CollectionBrowseRecord {
  return {
    ...recording.collection,
    presentationKindSource: 'mixed',
    visibility: 'public',
    curator: recording.collection.curator,
    preview: { state: 'loaded', members: collectionStoryMembers.map((member) => subjectOf(member.subject)!) },
  };
}
