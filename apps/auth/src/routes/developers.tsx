import { createFileRoute } from '@tanstack/react-router';
import { DeveloperConsole } from '../developer-console';
import { m } from '../paraglide/messages.js';

export const Route = createFileRoute('/developers')({
  head: () => ({ meta: [{ title: `${m.auth_home_developers()} · REZICS` }] }),
  component: DeveloperConsole,
});
