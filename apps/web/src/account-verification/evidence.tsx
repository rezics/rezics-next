import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { ArrowUpRight, ChevronDown } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { AgentVerificationRequest } from '../settings/verification-core';

const linkClass =
  'inline-flex max-w-full ui-control items-center font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

function safeProof(url: string) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed : null;
  } catch {
    return null;
  }
}

export function Evidence({ request }: { request: AgentVerificationRequest }) {
  return (
    <div className="space-y-4">
      <p className="max-w-prose leading-7 whitespace-pre-wrap wrap-anywhere">{request.statement}</p>
      {request.links.length ? (
        <ul className="space-y-2" aria-label={m.av_proof_links()}>
          {request.links.map((link, index) => {
            const proof = safeProof(link.url);
            return (
              <li key={`${index}-${link.url}`}>
                {proof ? (
                  <a
                    href={proof.href}
                    className={`${linkClass} gap-2`}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                  >
                    <span className="min-w-0">
                      <bdi>{link.label}</bdi>
                      <bdi dir="ltr" className="block text-sm font-normal text-muted-foreground">
                        {proof.host}
                      </bdi>
                    </span>
                    <ArrowUpRight aria-hidden="true" className="size-4 shrink-0" />
                  </a>
                ) : (
                  <bdi>{link.label}</bdi>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground">{m.av_no_links()}</p>
      )}
    </div>
  );
}

export function ApplicationEvidence({ request }: { request: AgentVerificationRequest }) {
  return (
    <details key={request.id} className="group space-y-3">
      <NativeDisclosureSummary className="ui-control flex cursor-pointer items-center gap-2 py-2.5 font-medium">
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180" />
        <span>
          {m.settings_verification_statement()}
          {request.links.length > 0 && ` · ${m.av_proof_links()} (${request.links.length})`}
        </span>
      </NativeDisclosureSummary>
      <Evidence request={request} />
    </details>
  );
}
