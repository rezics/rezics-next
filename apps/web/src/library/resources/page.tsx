import { useRouter } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useLibraryApplication, useOperationAdmission } from '../application';
import { useFollowingReturn } from '../following-reading/return';
import { LibraryNavigation } from '../workspace/library-nav';
import { useCurrentLibraryNavigation } from '../workspace/pins-current';
import { addressOf, link, resourceHref } from './common';
import type { Access } from './operations';
import { Resources } from './workspace';

const operations = ['library_resource.list', 'library_resource.get', 'library_resource.put'] as const;

export function ResourcesPage({ search }: { search: string }) {
  const locale = getLocale();
  const address = addressOf(search);
  const router = useRouter();
  const app = useLibraryApplication();
  const location = app.useReaderAddress(null, undefined, locale);
  const origin = app.useReaderCurrentOrigin(JSON.stringify([locale, location.key, search]), operations);
  const admission = useOperationAdmission(address?.ref ? operations[1] : operations[0]);
  const { data } = useCurrentLibraryNavigation(locale, 8, 'resources');
  const [suspended, suspend] = useState(false);
  useFollowingReturn(
    () => true,
    () => suspend(true),
    () => suspend(false),
  );
  const viewer = operations.map((_, i) => origin.admissionKey(i)).join('/');
  const access = useMemo<Access>(() => {
    const current = () => location.isCurrent() && origin.current(0) && origin.current(1);
    return {
      current,
      writable: origin.allowed[2] === true,
      async send(request, signal) {
        const { resourceRequest } = await import('./server');
        signal.throwIfAborted();
        const index = request.op === 'save' ? 2 : request.op === 'get' ? 1 : 0;
        const token = origin.credential(index);
        if (!origin.subject || !token || !current()) return { op: 'failed', status: 401 };
        const reply = await resourceRequest({
          data: { expectedReader: origin.subject, expectedCredential: token, request },
          headers: { 'X-CSRF-Token': token },
          signal,
        });
        if (!current() || origin.credential(index) !== token) return { op: 'failed', status: 401 };
        return reply;
      },
    };
  }, [viewer, origin.boundary, location.key]);
  const navigation = (
    <LibraryNavigation
      current="resources"
      currentHref={address ? resourceHref(address) : undefined}
      besideTitle
      pins={data.pins}
      collections={data.collections}
      collectionsState={data.collectionsState ?? 'loaded'}
    />
  );
  if (
    !address ||
    address.scope === 'local' ||
    suspended ||
    admission !== 'available' ||
    !origin.subject ||
    !origin.session.csrfToken ||
    !origin.allowed[0] ||
    !origin.allowed[1]
  ) {
    return (
      <article className="mx-auto w-full max-w-3xl space-y-4 px-4 py-6">
        {navigation}
        <h1 className="text-2xl font-semibold">{m.library_resources()}</h1>
        <p role="status">
          {!address
            ? m.library_resource_invalid_link()
            : address.scope === 'local'
              ? m.library_resource_local()
              : suspended || admission === 'unknown'
                ? m.candidate_loading()
                : admission === 'denied'
                  ? m.library_resource_denied()
                  : m.library_resource_unavailable()}
        </p>
        <a className={link} href={resourceHref({ scope: 'personal' })}>
          {m.library_resource_personal()}
        </a>
      </article>
    );
  }
  return (
    <Resources
      key={viewer + address.scope}
      address={address}
      access={access}
      navigation={navigation}
      navigate={(destination) => {
        if (access.current()) void router.navigate({ href: resourceHref(destination) });
      }}
    />
  );
}
