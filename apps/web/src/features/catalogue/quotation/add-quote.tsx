import { candidateSession, useCatalogueLifetime } from '../../pages/candidate-reading-application';
import { usePageVisitHost } from '../../pages/visit-host-port';
import { createCatalogueSubject, readCatalogueCreateEligibility } from '../create-subject-actions';
import { editorRequest } from '../editor-request';
import { QuoteAction, type QuoteEntry } from './quote-action';

export const AddQuote = candidateSession(function AddQuote(props: QuoteEntry) {
  const reader = useCatalogueLifetime('quote-create');
  const host = usePageVisitHost();
  const { state, csrfToken } = host.useSessionObservation();
  return (
    <QuoteAction
      {...props}
      authority={async () =>
        state === 'signed-out'
          ? { state: 'guest' }
          : reader.live()
            ? readCatalogueCreateEligibility()
            : { state: 'unknown', reason: 'unavailable' }
      }
      submit={(command) =>
        createCatalogueSubject({
          data: editorRequest(command, reader),
          headers: { 'X-CSRF-Token': csrfToken ?? '' },
        })
      }
    />
  );
});
