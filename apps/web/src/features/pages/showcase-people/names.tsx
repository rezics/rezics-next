import type { SubjectRead } from '@rezics/client';
import type { PageLink } from '../shared';
import { PeopleNamesEntry } from '../../catalogue/people-names/entry';

/** Keep the existing Person/Character mounting and its disclosed page/link adapter. */
export function SuppliedNames({
  reading,
}: {
  reading: { public: SubjectRead; locale: string; link?: PageLink; release?: object; reader?: object };
}) {
  return (
    <div className="min-w-0 border-t border-border pt-2 [overflow-wrap:anywhere]" data-slot="profile-names">
      <PeopleNamesEntry reading={reading} />
    </div>
  );
}
