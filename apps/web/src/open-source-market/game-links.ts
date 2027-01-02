import { libraryCopiesHref } from '@rezics/launcher-contract';
import type { SubjectHref } from '../subject/subject-href';
import { projectBuildsHref } from './project-release-data';

/** Both pickers must open on the same work. Neither link selects or installs a copy. */
export function gameAcquisitionLinks(subject: SubjectHref) {
  const copies = libraryCopiesHref(subject.params.id);
  if (!copies) return;
  return { copies, builds: projectBuildsHref(subject) };
}
