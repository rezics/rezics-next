import { Button } from '@rezics/ui/shadcn/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@rezics/ui/shadcn/dialog';
import { Search } from 'lucide-react';
import { lazy, Suspense } from 'react';
import { m } from '../../../paraglide/messages.js';
import { searchSessionOwner } from '../../../search/search-session-owner';
import { useSession } from '../../../session/query';
import { useSubjectCommunityReading } from '../../pages/subject-community-lifetime';
import type { SoftwareFacts } from '../software-releases/model';

const Finder = lazy(() => import('./finder'));

type Props = {
  source: object;
  queryKey?: readonly unknown[] | undefined;
  id: string;
  locale: string;
  fields: SoftwareFacts;
  title: string;
};

export function SoftwareAlternatives(props: Props) {
  const session = useSession();
  const owner = searchSessionOwner(session);
  if (!owner) return null;
  return <Entry {...props} owner={owner} reader={session.state === 'signed-in' ? (session.subject ?? null) : null} />;
}

function Entry({
  source,
  queryKey,
  id,
  locale,
  fields,
  title,
  owner,
  reader,
}: Props & { owner: string; reader: string | null }) {
  const reading = useSubjectCommunityReading({
    source,
    queryKey,
    descriptor: JSON.stringify([id, locale]),
    reader,
  });
  const o = { locale: locale as never };
  if (!reading.available) return null;
  const version = fields.version?.value;
  const stores = fields.links.find((row) => row.property === 'rezics:distributedOn')?.targets ?? [];
  return (
    <Dialog key={reading.key}>
      <DialogTrigger render={<Button type="button" className="ui-control my-2" variant="outline" />}>
        <Search aria-hidden />
        {m.software_alt_find({}, o)}
      </DialogTrigger>
      <DialogContent className="overflow-clip grid-rows-[auto_minmax(0,1fr)] gap-3 p-4 sm:max-w-2xl sm:p-6">
        <div className="min-w-0 pe-9">
          <DialogTitle>{m.software_alt_find({}, o)}</DialogTitle>
          <DialogDescription className="mt-1 line-clamp-2 wrap-anywhere">
            <bdi>{title}</bdi> ·{' '}
            <bdi>
              {version?.type === 'value' && typeof version.content === 'string'
                ? version.content
                : m.subject_compare_need_unknown({}, o)}
            </bdi>
          </DialogDescription>
        </div>
        <Suspense fallback={<p role="status">{m.candidate_loading({}, o)}</p>}>
          <Finder
            owner={owner}
            id={id}
            locale={locale}
            current={reading.isCurrent}
            stores={stores}
            licenseLabel={fields.labels.license.text}
          />
        </Suspense>
      </DialogContent>
    </Dialog>
  );
}
