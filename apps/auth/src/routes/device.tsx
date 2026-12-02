import { createFileRoute } from '@tanstack/react-router';
import { DeviceVerificationPage } from '../device-verification-view';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/device')({
  head: () => ({ meta: [{ title: `${m.auth_device_heading()} · REZICS` }] }),
  component: DeviceVerificationPage,
});
