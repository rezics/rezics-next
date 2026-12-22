import { createFileRoute } from '@tanstack/react-router';
import { m } from '../paraglide/messages.js';
import { PlatformAdminPage } from '../platform-admin';

export const Route = createFileRoute('/admin')({
  head: () => ({ meta: [{ title: `${m.auth_admin_heading()} · REZICS` }] }),
  component: PlatformAdminPage,
});
