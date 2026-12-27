import { defaultReader } from '../../../subject/reader';
import type { SubjectPageData } from '../../pages/page-model';
import { pageText } from '../../pages/shared';
import { subjectCatalogueTagDefinitions } from '../../pages/subject-catalogue-metadata';
import { publicPublicationStatements } from '../../pages/subject-metadata';
import { subjectPageRealm, subjectPageTitle } from '../../pages/subject-page-summary';
import { subjectBody } from '../../pages/subject-read';
import { candidateContext } from '../candidate-context';
import { releaseFileScope } from '../software-releases/file-model';
import {
  projectSoftwareFacts,
  releaseOfSoftware,
  softwareLicense,
  softwareReleaseType,
  softwareVersion,
  type SoftwareFact,
} from '../software-releases/model';

// A saved identifier is a request for a fresh public overview, never evidence from a search result.
export function readCandidate(page: SubjectPageData, id: string, locale: string) {
  if (page.subject !== id || page.requestedBoard || page.requestedReader || subjectPageRealm(page)) return;
  const read = subjectBody(page);
  if (!read || read.subject.type !== softwareReleaseType || read.subject.context !== candidateContext) return;
  const scope = releaseFileScope(page, read, defaultReader);
  if (scope?.context.population.kind !== 'global') return;
  const definitions = subjectCatalogueTagDefinitions(read.subject, page.catalogue);
  const facts = definitions && projectSoftwareFacts(read, definitions, locale);
  if (!facts) return;
  const visible = (property: string) => publicPublicationStatements(read.subject, property, defaultReader, locale);
  const value = (row: SoftwareFact) =>
    row.value.type === 'value' && typeof row.value.content === 'string' && row.value.content.trim()
      ? row.value.content
      : undefined;
  const version = facts.version && visible(softwareVersion).find((row) => row.id === facts.version?.id);
  const licenses = visible(softwareLicense).flatMap((row) => {
    const fact = facts.licenses.find((fact) => fact.id === row.id);
    const text = fact && value(fact);
    return text ? [{ row, text, cited: !!fact?.sources.length }] : [];
  });
  const application = facts.application;
  return {
    scope,
    title: subjectPageTitle(page, locale),
    description: pageText(read.subject.descriptions, locale),
    application:
      application && visible(releaseOfSoftware).some((row) => row.id === application.membership)
        ? application
        : undefined,
    version:
      version && facts.version && value(facts.version) ? { row: version, text: value(facts.version) } : undefined,
    licenses,
    stores: facts.links.find((row) => row.property === 'rezics:distributedOn')?.targets ?? [],
    files: facts.links.some((row) => row.property === 'rezics:hasFile'),
  };
}
