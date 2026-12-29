import { Maximize2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { isAssetShelf } from '../../library/asset-shelf';
import { ZoneColumns } from '../../shell/zone-panels';
import type { SubjectPageData } from './page-model';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/model';
import { subjectBody } from './subject-read';

/** The public overview may supply vocabulary only. Keep the Zone's own admitted record and actions. */
export function corroborateZoneSubject(page: SubjectPageData, overview: SubjectPageData): SubjectPageData {
  if (!page.subject || page.subject !== overview.subject || page.account || overview.account || page.catalogue)
    return page;
  const { catalogue } = overview;
  if (!catalogue || catalogue.state !== 'released' || !isAssetShelf(catalogue.type)) return page;
  const local = subjectBody(page);
  const native = subjectBody(overview);
  if (!local || !native || local.account || native.account) return page;
  const { subject } = local;
  const definitions = subjectCatalogueTagDefinitions(subject, catalogue);
  if (
    !subject.context ||
    !Number.isSafeInteger(subject.revision) ||
    subject.type !== native.subject.type ||
    subject.revision !== native.subject.revision ||
    subject.release !== native.subject.release ||
    subject.context !== native.subject.context ||
    (page.context && subject.context !== page.context.id) ||
    (overview.context && subject.context !== overview.context.id) ||
    !definitions?.types[subject.type]
  )
    return page;
  return {
    ...page,
    zoneAssetVocabulary: { state: 'released', type: subject.type, digest: subject.release, definitions },
  };
}

export function AssetExpandHint() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute end-3 bottom-3 z-10 grid size-11 place-items-center rounded-full border border-white/20 bg-black/65 text-white backdrop-blur-md group-hover:bg-black/85"
    >
      <Maximize2 className="size-5" />
    </span>
  );
}

/** Gate the hint on the actual visible, zoomable cover. A withheld image keeps its own reveal action. */
function AssetPoster({ cover, preview }: { cover: ReactNode; preview: ReactNode }) {
  return (
    <div className="group relative">
      {cover}
      <div className="hidden group-has-[[data-slot=cover][data-state=loaded]]:block">
        <AssetExpandHint />
      </div>
      {preview && (
        <div className="mt-2 flex max-w-[calc(100%-5rem)] group-has-[[data-slot=cover][data-state=loaded]]:absolute start-3 bottom-3 z-10 rounded-full group-has-[[data-slot=cover][data-state=loaded]]:bg-black/75 group-has-[[data-slot=cover][data-state=loaded]]:text-white">
          {preview}
        </div>
      )}
    </div>
  );
}

type Detail = {
  label: string;
  media: ReactNode;
  cover?: ReactNode;
  preview?: ReactNode;
  identity: ReactNode;
  inspector: ReactNode;
  actions: ReactNode;
  menu?: ReactNode;
  children?: ReactNode;
};

/** A single action host follows the preview on phones. A record without media still leads with its title. */
export function AssetDetailLayout({
  label,
  media,
  cover,
  preview,
  identity,
  inspector,
  actions,
  menu,
  children,
}: Detail) {
  const poster = !media && cover;
  const title = (
    <div data-slot="subject-identity" className="flex min-w-0 items-start gap-2">
      <div className="min-w-0 flex-1 space-y-1.5">{identity}</div>
      {menu}
    </div>
  );
  return (
    <header
      id="subject-identity"
      data-slot="subject-header"
      data-detail-lead=""
      data-subject-family="asset"
      className="min-w-0"
    >
      <ZoneColumns
        label={label}
        inspector={
          <div className="min-w-0 space-y-3">
            {(media || poster) && title}
            {inspector}
            <div data-slot="subject-detail-actions" className="grid min-w-0 grid-cols-1 gap-2 empty:hidden">
              {actions}
            </div>
          </div>
        }
        below={
          <div data-slot="subject-description" className="min-w-0 space-y-3 empty:hidden">
            {children}
          </div>
        }
      >
        {poster ? <AssetPoster cover={poster} preview={preview} /> : media || title}
        {!poster && preview && <div className="mt-2 flex flex-wrap justify-end">{preview}</div>}
      </ZoneColumns>
    </header>
  );
}
