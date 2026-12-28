import { useState } from 'react';
import { PageStory, PatternStory } from '../../page';
import { AccountHandoffPreview } from '../../account/security/account-example';
import { notebookExample } from './passage-notebook';
import { notesExample } from './selected-notes';
import { exampleAccountId } from '../../../kernel/fake/settings-account';
import { PassageNotebookDownloadContext } from '../../../library/passage-notebook/download';
import type { ExportArtifact } from '../../../library/private-export/contract';
import { PrivateLibraryExportPage } from '../../../library/private-export/page';
import { LibraryExportPortContext } from '../../../library/private-export/port';
import { exportRecording, recordedExportPort } from '../../../library/private-export/recording';

export const admitted = [
  'personal_library',
  'library_portability',
  'library_export.create',
  'reading_progress',
  'collections',
];

export function RecordedVisit({
  failSave = false,
  path,
  interrupted = false,
}: {
  failSave?: boolean;
  interrupted?: boolean;
  path?: '/settings#account' | '/library/export';
}) {
  const settings = path === '/settings#account';
  const [runtime] = useState(() => {
    const capture = settings ? notesExample() : exportRecording();
    const owner = settings ? exampleAccountId : '01a1dc04-3b1c-7062-ab77-22003c8df62f';
    const recording = recordedExportPort(capture);
    if (interrupted) {
      const read = recording.port.page;
      let reads = 0;
      recording.port.page = async (command) => {
        const result = await read(command);
        return ++reads === 5 ? { kind: 'unknown', command } : result;
      };
    }
    const controller = new AbortController();
    let saves = 0;
    let notes = 0;
    return {
      ...recording,
      owner,
      notebook: notebookExample(owner, interrupted, failSave),
      visit: {
        subject: owner,
        csrfToken: 'recording-csrf',
        controller,
        current: () => !controller.signal.aborted,
        retire: () => controller.abort(),
      },
      deliver: (file: ExportArtifact) => {
        if (settings && file.filename === 'rezics-personal-notes.json') return notes++ > 0;
        return new TextDecoder().decode(file.bytes) === capture.artifact && !(failSave && saves++ === 0);
      },
    };
  });
  if (path)
    return (
      <LibraryExportPortContext.Provider value={{ ...runtime.port, now: runtime.now, deliver: runtime.deliver }}>
        <PassageNotebookDownloadContext.Provider value={runtime.notebook}>
          <AccountHandoffPreview>
            <PageStory path={path} accountId={runtime.owner} visitor="Signed In" prepareSessionOnEntry />
          </AccountHandoffPreview>
        </PassageNotebookDownloadContext.Provider>
      </LibraryExportPortContext.Provider>
    );
  return (
    <PatternStory path="/library/export" visitor="Signed In">
      <LibraryExportPortContext.Provider value={runtime.port}>
        <PassageNotebookDownloadContext.Provider value={runtime.notebook}>
          <PrivateLibraryExportPage visit={runtime.visit} now={runtime.now} deliver={runtime.deliver} />
        </PassageNotebookDownloadContext.Provider>
      </LibraryExportPortContext.Provider>
    </PatternStory>
  );
}
