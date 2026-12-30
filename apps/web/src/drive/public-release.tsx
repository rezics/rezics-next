import type { DriveCall } from '@rezics/operations/drive';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { Resolved } from './links';
import { DriveContext } from './state';

export default function PublicRelease({ call, id }: { call: DriveCall; id: string }) {
  return (
    <DriveContext value={{ call, can: () => false, generation: 0, refresh: () => undefined }}>
      <div className="mx-auto grid w-full min-w-0 max-w-3xl gap-6 px-2 py-4 wrap-anywhere sm:px-4 sm:py-6">
        <PageHeading>{m.drive_published()}</PageHeading>
        <Resolved id={id} guest />
      </div>
    </DriveContext>
  );
}
