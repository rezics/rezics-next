import { useState } from 'react';
import { coverSrc } from '../../media/cover-src';
import type { RealmEntryPresentation } from './contract';

export function RealmEntryAvatar({ presentation }: { presentation: RealmEntryPresentation }) {
  const [failed, setFailed] = useState(false);
  const image = presentation.avatar;
  return (
    <div className="w-[72px] space-y-1 sm:w-24">
      <div
        className="flex aspect-square items-center justify-center overflow-hidden rounded-full bg-muted"
        aria-hidden="true"
      >
        {image.state === 'available' && !failed ? (
          <img
            alt=""
            src={coverSrc(image.mediaId, image.format, image.width)}
            className="size-full object-cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <span className="text-2xl">{[...presentation.identity.name].slice(0, 2).join('')}</span>
        )}
      </div>
    </div>
  );
}
