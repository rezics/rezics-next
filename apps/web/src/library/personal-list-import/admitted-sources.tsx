import type { ReactNode } from 'react';
import { useOperation } from '../../kernel/exposure';
import { ImportSourceChoices, ImportSourceContext, type ImportSource } from './sources';

/** Alternative destinations share the current exposure observation. Only the requested route loads a producer. */
export function AdmittedImportSources({ current, children }: { current: ImportSource; children: ReactNode }) {
  return (
    <ImportSourceContext.Provider value={<SourceLinks current={current} />}>{children}</ImportSourceContext.Provider>
  );
}

function SourceLinks({ current }: { current: ImportSource }) {
  const canWriteEntry = useOperation('library_entry.put');
  const admitted = {
    goodreads: useOperation('library_import_goodreads.preview'),
    anilist: useOperation('library_import_anilist.preview'),
    bangumi: useOperation('library_bangumi.preview'),
    mal: useOperation('library_mal.preview'),
    vndb: useOperation('library_vndb.preview') && canWriteEntry,
  };
  return <ImportSourceChoices current={current} admitted={admitted} />;
}
