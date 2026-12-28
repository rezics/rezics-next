import type { SelectedContext } from '@rezics/composition';
import type { Subject } from '../../../subject/read-contract';
import type { Reader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import { subjectPageRealm } from '../../pages/subject-page-summary';
import type { subjectBody } from '../../pages/subject-read';
import { softwareReadingKind } from './model';
import { fileContext } from './file-context';

export type FileScope = {
  id: string;
  revision: Subject['revision'];
  release: string;
  context: SelectedContext;
  reader: Reader;
  requestedReader: string | null;
  board: string | undefined;
};

export function releaseFileScope(
  page: SubjectPageData,
  read: ReturnType<typeof subjectBody>,
  reader: Reader,
  kind: 'application' | 'release' = 'release',
): FileScope | undefined {
  if (!read || page.account || read.account || page.subject !== read.subject.id) return;
  const { subject } = read;
  const definitions = subjectCatalogueTagDefinitions(subject, page.catalogue);
  if (!definitions || softwareReadingKind(definitions, subject.type) !== kind) return;
  const context = fileContext(page.context, subject.context, subjectPageRealm(page));
  if (!context) return;
  return {
    id: subject.id,
    revision: subject.revision,
    release: subject.release,
    context,
    reader,
    requestedReader: page.requestedReader ?? null,
    board: page.requestedBoard,
  };
}
