import { BrowserSession } from './browser-session';
import type { ReaderScope } from './contract';
import type { SelectLanguage } from './language';
import { NarrataReaderView } from './reader-view';

export default function NarrataPlay({ selectLanguage, ...scope }: ReaderScope & { selectLanguage: SelectLanguage }) {
  return (
    <BrowserSession scope={scope}>
      {(session) => <NarrataReaderView session={session} selectLanguage={selectLanguage} />}
    </BrowserSession>
  );
}
