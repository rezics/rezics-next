import { childIntent } from '../../features/catalogue/child-create';
import { ChildCreate } from '../../features/catalogue/child-create-view';
import type { CreateTransport } from '../../features/catalogue/create-subject';
import { candidateSession } from '../../subject/candidate-lifetime';
import { editorRequest } from '../../features/catalogue/editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { createFileRoute } from '@tanstack/react-router';
import { RelatedWorkCreate } from '../../features/catalogue/related-work-handoff-view';
import {
  createCatalogueSubject,
  readCatalogueCreateEligibility,
  readCreatedCatalogueSubject,
} from '../../features/catalogue/create-subject-actions';
import { readCreateTypeDescriptor, readCreateTypePage } from '../../features/catalogue/type-directory';
import { useSession } from '../../session/query';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';

export const Route = createFileRoute('/catalogue/new')({
  validateSearch: (search: Record<string, unknown>) => ({
    ...childIntent(search),
    relatedWorkHandoff:
      typeof search.relatedWorkHandoff === 'string' && /^[0-9a-f-]{36}$/i.test(search.relatedWorkHandoff)
        ? search.relatedWorkHandoff
        : undefined,
  }),
  head: ({ match }) =>
    pageHead({ title: m.catalogue_create_title(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: candidateSession(NewSubjectPage),
});

function NewSubjectPage() {
  const editorWork = useCatalogueLifetime('transport');
  const { state, csrfToken, subject } = useSession();
  const search = Route.useSearch();
  const { relatedWorkHandoff } = search;
  const intent = !relatedWorkHandoff && childIntent(search);
  const transport: CreateTransport = {
    typeDirectory: {
      page: (input) => readCreateTypePage({ data: input }),
      descriptor: (typeId) => readCreateTypeDescriptor({ data: typeId }),
    },
    eligibility: () => readCatalogueCreateEligibility(),
    submit: (command) =>
      createCatalogueSubject({
        data: editorRequest(command, editorWork),
        headers: { 'X-CSRF-Token': csrfToken ?? '' },
      }),
    read: (id) => readCreatedCatalogueSubject({ data: id }),
  };
  const identityIntake = { viewerKey: JSON.stringify([state, subject ?? '', csrfToken ?? '']), viewerState: state };
  if (intent)
    return (
      <ChildCreate
        key={JSON.stringify([intent, editorWork.generation])}
        intent={intent}
        reader={editorWork.reader}
        live={editorWork.live}
        locale={getLocale()}
        session={state}
        onNavigate={(href) => window.location.assign(href)}
        transport={transport}
        identityIntake={identityIntake}
      />
    );
  return (
    <RelatedWorkCreate
      locale={getLocale()}
      session={state}
      onNavigate={(href) => window.location.assign(href)}
      reader={editorWork.reader}
      readerLive={editorWork.live}
      {...(relatedWorkHandoff ? { token: relatedWorkHandoff } : {})}
      identityIntake={identityIntake}
      transport={transport}
    />
  );
}
