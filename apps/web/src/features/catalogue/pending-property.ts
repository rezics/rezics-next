import { useState } from 'react';

/** Only uncommitted menu choices expire. A later release must not revive them or choose another field. */
export function usePendingProperty(offered: (property: string) => boolean) {
  const [choice, setChoice] = useState({ property: '', withdrawn: false });
  const expired = !!choice.property && !offered(choice.property);
  if (expired) setChoice({ property: '', withdrawn: true });
  return {
    property: expired ? '' : choice.property,
    withdrawn: expired || choice.withdrawn,
    choose: (property: string) => setChoice({ property, withdrawn: false }),
  };
}
