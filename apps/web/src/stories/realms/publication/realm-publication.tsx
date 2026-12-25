import { useEffect, useState } from 'react';
import { RealmShelf } from '../../../session/community-application';
import { readRealmPage } from '../../../community/realm-actions';
import type { RealmPageData } from '../../../community/realm-page-model';
import { publicationSubjectSearch } from '../../../community/publication-subject-picker';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { curatorId, interfaceRealmAddress, prepareCuratorShelf } from '../../../kernel/fake/realm-home-interface';
import { PatternStory } from '../../page';

export const publicationSpaceAddress = interfaceRealmAddress;

export function curatorVisit() {
  const releaseRequests = prepareStoryServerRequests();
  const releaseShelf = prepareCuratorShelf();
  return () => {
    releaseShelf();
    releaseRequests();
  };
}

function Shelf({ unavailable, frozen }: { unavailable: boolean; frozen: boolean }) {
  const [page, setPage] = useState<RealmPageData | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    const release = curatorVisit();
    void readRealmPage({ data: { address: publicationSpaceAddress, credentialMode: 'session' } }).then(
      (value) => {
        if (active) setPage(value);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
      release();
    };
  }, []);
  if (failed || (page && !page.realm)) return <p role="status">{m.realm_shelf_unavailable()}</p>;
  if (!page?.realm) return null;
  return (
    <div className="space-y-10">
      <RealmShelf
        realm={page.realm}
        frozen={frozen}
        search={
          unavailable
            ? publicationSubjectSearch(getLocale(), async () => {
                throw new Error('Constructed Search dependency failure');
              })
            : undefined
        }
      />
    </div>
  );
}

/** Mount the same illustrative Realm home and shelf reads as the routed community preview. */
export function RealmPublicationExample({
  unavailable = false,
  frozen = false,
}: {
  unavailable?: boolean;
  frozen?: boolean;
}) {
  return (
    <PatternStory visitor="Signed In" accountId={curatorId} path={`/realms/by-address/${publicationSpaceAddress}`}>
      <Shelf unavailable={unavailable} frozen={frozen} />
    </PatternStory>
  );
}
