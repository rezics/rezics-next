import { ResourceIdentifier } from '../resource-identifier';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';

type Term = { scheme: string; concept: string };

export function TermIdentity({
  item,
  peers,
  locale = getLocale(),
}: {
  item: Term;
  peers: readonly Term[];
  locale?: string;
}) {
  const options = { locale: locale as ReturnType<typeof getLocale> };
  return (
    <dl className="text-xs">
      <dt>{m.bd_names_scheme({}, options)}</dt>
      <dd>
        <ResourceIdentifier
          value={item.scheme}
          peers={peers.map((term) => term.scheme)}
          label={m.bd_names_scheme({}, options)}
          locale={locale}
        />
      </dd>
      <dt>{m.bd_names_concept({}, options)}</dt>
      <dd>
        <ResourceIdentifier
          value={item.concept}
          peers={peers.map((term) => term.concept)}
          label={m.bd_names_concept({}, options)}
          locale={locale}
        />
      </dd>
    </dl>
  );
}
