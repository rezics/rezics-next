import { QueryClientContext } from '@tanstack/react-query';
import { useContext, useMemo } from 'react';
import { ReaderAccountDisplay } from './display-account';
import { HostedBookReader, type HostedBookReaderProps } from './hosted-book-reader';
import { createNativeHostedBookSource, type NativeHostedBookAdmissionSource } from './native-source';

export type NativeHostedBookReaderProps = Omit<
  HostedBookReaderProps,
  'source' | 'readingIdentity' | 'credentialMode'
> & {
  admission: NativeHostedBookAdmissionSource;
};

/** The host supplies real publication/target admission and prepared-viewer observations for this mount. */
export function NativeHostedBookReader({ admission, ...props }: NativeHostedBookReaderProps) {
  const source = useMemo(() => createNativeHostedBookSource(admission, props.locale), [admission, props.locale]);
  const observed = admission.getSnapshot();
  const client = useContext(QueryClientContext);
  const reader = (
    <HostedBookReader
      {...props}
      source={source}
      readingIdentity={admission}
      credentialMode={observed.state === 'current' ? observed.viewer.kind : 'session'}
    />
  );
  if (!client || props.address.kind !== 'chapter' || observed.state !== 'current' || observed.viewer.kind !== 'session')
    return reader;
  return (
    <ReaderAccountDisplay key={observed.viewer.subject} owner={observed.viewer.subject}>
      {reader}
    </ReaderAccountDisplay>
  );
}
