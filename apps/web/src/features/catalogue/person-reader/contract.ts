import type { SelectedContext } from '@rezics/composition';
import type { SubjectRead } from '@rezics/client';
import type { PageLink } from '../../pages/shared';
import type { Reader } from '../../../subject/reader';
import type { PersonDefinitions } from './model';

export const personReaderAnchor = 'person-biography';

export type PersonDefinitionsLoader = (locale: string) => Promise<PersonDefinitions | null>;

export type ProfileReading = {
  public: SubjectRead;
  selection?: SelectedContext | undefined;
  documents?: unknown;
  locale: string;
  release: PersonDefinitions;
  link?: PageLink;
  reader?: Reader;
};
