import {
  CatalogueField,
  CatalogueName,
  CuratorFilter,
  usePublicAccountName,
} from '../../library/library-identity-fields';
import {
  PublicCollectionDiscoveryView,
  type PublicCollectionDiscoveryProps,
} from '../../library/public-collection-discovery/page';
import { PreviewScope } from '../../threads/subject-boards/preview-scope';

export function PublicCollectionDiscoveryPage<Row extends { id: string }>(props: PublicCollectionDiscoveryProps<Row>) {
  const { curator, subject } = props.selection ?? {};
  const curatorName = usePublicAccountName(curator);
  return (
    <PreviewScope identity={subject}>
      <PublicCollectionDiscoveryView
        {...props}
        curator={curatorName}
        subject={subject && <CatalogueName id={subject} />}
        renderIdentityFilters={(curatorLabel, subjectLabel) => (
          <>
            <CuratorFilter label={curatorLabel} current={curator}>
              {curatorName}
            </CuratorFilter>
            <CatalogueField name="subject" label={subjectLabel} current={subject} />
          </>
        )}
      />
    </PreviewScope>
  );
}
