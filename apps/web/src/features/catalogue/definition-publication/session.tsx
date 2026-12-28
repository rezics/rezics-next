import { useQuery } from '@tanstack/react-query';
import { useCatalogueLifetime } from '../../../subject/candidate-lifetime';
import { editorRequest } from '../editor-request';
import { readCatalogueCreateEligibility } from '../create-subject-actions';
import { m } from '../../../paraglide/messages.js';
import { DefinitionPublicationWorkspace } from './workspace';
import {
  createDefinitionPublicationSubject,
  openDefinitionPublication,
  previewDefinitionPublication,
  type publicationAddress,
  readDefinitionPublicationBuild,
  readDefinitionPublicationExtension,
  readDefinitionPublicationRelease,
  readDefinitionPublicationSubject,
  submitDefinitionPublication,
} from './actions';

export function DefinitionPublicationSession({
  address,
  locale,
}: {
  address: ReturnType<typeof publicationAddress>;
  locale: string;
}) {
  const visit = useCatalogueLifetime(JSON.stringify([locale, address.scope, address.context]));
  const opening = useQuery({
    queryKey: ['definition-publication', locale, address, visit.generation],
    queryFn: () => openDefinitionPublication({ data: address }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  if (opening.isPending) return <p role="status">{m.guide_loading()}</p>;
  return (
    <DefinitionPublicationWorkspace
      locale={locale}
      scope={address.scope}
      key={visit.generation}
      initial={opening.data ?? { ok: false, reason: 'unavailable' }}
      eligibility={() => readCatalogueCreateEligibility()}
      {...(address.context ? { context: address.context } : {})}
      transport={{
        open: (scope, context) => openDefinitionPublication({ data: { scope, ...(context ? { context } : {}) } }),
        preview: (document, context, expectedHead) =>
          previewDefinitionPublication({
            data: {
              document,
              ...(context ? { context } : {}),
              ...(expectedHead === undefined ? {} : { expectedHead }),
            },
          }),
        submit: async (command) =>
          visit.live()
            ? submitDefinitionPublication({ data: editorRequest(command, visit) })
            : { ok: false, reason: 'denied' },
        readRelease: (digest) => readDefinitionPublicationRelease({ data: digest }),
        readExtension: (context, digest) => readDefinitionPublicationExtension({ data: { context, digest } }),
        readBuild: (root) => readDefinitionPublicationBuild({ data: root }),
        createSubject: async (type, key) =>
          visit.live()
            ? createDefinitionPublicationSubject({ data: editorRequest({ type, key }, visit) })
            : { ok: false, reason: 'denied' },
        readSubject: (id) => readDefinitionPublicationSubject({ data: id }),
      }}
    />
  );
}
