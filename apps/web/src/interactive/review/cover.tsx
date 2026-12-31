import { DisclosureSection } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { readInteractiveCover } from '../client';
import { useReviewRead } from './session';

type Props = { approvalId: string; expectedVersion: number; alt: string };

/** Only an explicit reviewer request fetches bytes. Closing releases both the request and the local URL. */
export function ReviewCover(props: Props) {
  const [open, toggle] = useState(false);
  return (
    <DisclosureSection label={m.subject_cover()} onToggle={(event) => toggle(event.currentTarget.open)}>
      {open && <SelectedCover {...props} />}
    </DisclosureSection>
  );
}

function SelectedCover({ approvalId, expectedVersion, alt }: Props) {
  const cover = useReviewRead(JSON.stringify([approvalId, expectedVersion]), (signal) =>
    readInteractiveCover({ approvalId, expectedVersion }, signal),
  );
  const [url, show] = useState<string>();
  const [failed, fail] = useState<string>();
  useLayoutEffect(() => {
    if (!cover.value) return;
    const src = URL.createObjectURL(cover.value);
    show(src);
    return () => URL.revokeObjectURL(src);
  }, [cover.value]);

  return (
    <figure className="grid min-w-0 gap-2">
      <figcaption dir="auto" className="text-sm text-muted-foreground">
        {alt}
      </figcaption>
      {cover.notice}
      {cover.value &&
        url &&
        (failed === url ? (
          <div role="alert" className="flex flex-wrap items-center gap-2">
            {m.editor_media_image_unavailable()}
            <Button type="button" variant="outline" className="ui-control" onClick={cover.refresh}>
              {m.changes_retry()}
            </Button>
          </div>
        ) : (
          <img src={url} alt={alt} className="max-h-96 max-w-full object-contain" onError={() => fail(url)} />
        ))}
    </figure>
  );
}
