import { BrowserSession } from './browser-session';
import type { ReaderScope } from './contract';
import { NarrataReaderView } from './reader-view';

export default function NarrataPlay(scope: ReaderScope) {
  return <BrowserSession scope={scope}>{(session) => <NarrataReaderView session={session} />}</BrowserSession>;
}
