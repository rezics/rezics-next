import { childIntent } from './child-create';
import { ChildCreate } from './child-create-view';
import type { CreateTransport } from './create-subject';
import { editorRequest } from './editor-request';
import { useCatalogueLifetime } from '../../subject/candidate-lifetime';
import { RelatedWorkCreate } from './related-work-handoff-view';
import {
  createCatalogueSubject,
  readCatalogueCreateEligibility,
  readCreatedCatalogueSubject,
} from './create-subject-actions';
import { readCreateTypeDescriptor, readCreateTypePage } from './type-directory';
import { useSession } from '../../session/query';
import { getLocale } from '../../paraglide/runtime.js';
import type { createSubjectSearch } from './create-subject-search';

export function CreateSubjectSession({ search }: { search: ReturnType<typeof createSubjectSearch> }) {
  const locale = getLocale();
  const editorWork = useCatalogueLifetime('transport');
  const { state, csrfToken, subject } = useSession();
  const { relatedWorkHandoff } = search;
  const intent = !relatedWorkHandoff && childIntent(search);
  const transport: CreateTransport = {
    typeDirectory: {
      page: (input) => readCreateTypePage({ data: { ...input, locale } }),
      descriptor: (typeId) => readCreateTypeDescriptor({ data: { typeId, locale } }),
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
        locale={locale}
        session={state}
        onNavigate={(href) => window.location.assign(href)}
        transport={transport}
        identityIntake={identityIntake}
      />
    );
  return (
    <RelatedWorkCreate
      locale={locale}
      session={state}
      onNavigate={(href) => window.location.assign(href)}
      reader={editorWork.reader}
      readerLive={editorWork.live}
      {...(relatedWorkHandoff ? { token: relatedWorkHandoff } : { initialType: search.type })}
      identityIntake={identityIntake}
      transport={transport}
    />
  );
}
