import { createFileRoute, Outlet } from '@tanstack/react-router';
import { deskHead } from '../../blog/bridge/routes';
import { requireSignedIn } from '../../session/guard';

export const Route = createFileRoute('/my/pages')({
  staticData: { publicCache: false },
  beforeLoad: requireSignedIn,
  head: deskHead,
  component: Outlet,
});
