# Site Messaging

## Outcome

Platform-granted account holders can request a direct conversation, create and manage groups, read permitted
history and resume from an acknowledged send after reconnecting.

## Done when

- A three-account journey proves outsiders cannot list, open, read, acknowledge or publish to private conversations.
- The recipient can preview and answer a direct request. Group invitation, acceptance, leave, removal, ownership
  and re-invitation apply the current member tenure to disclosure.
- A lost acknowledgement can be retried with the same client message ID. Older and forward history pages preserve
  commit order. An account advances only its own read position, with correctly counted incoming messages.
- Platform revocation fences reads, writes and replay. Account terminalization redacts private authored content at
  disclosure and the production worker settles bounded native cleanup.
- The granted Web journey and realtime reconnect pass on the same native contract.

## Scope

The native store, generated client and cross-runtime assembly are owned by Messaging. Shared Web and realtime
owners integrate their respective surfaces. Explicit grants hold the feature closed under [release scope](../products/scope.md).

## Ownership

The [native contract](../../services/kernel/src/messaging/README.md) governs
`services/kernel/{src,db,test}/messaging` and its Kernel adapters. Accounts owns credentials, explicit Global grants,
current identity and terminal erasure. Web owns routes and shared UI. Realtime delivery owns subscriptions and
reconnection behavior.

## Dependencies

REZICS Access grants and Account terminal state, the Kernel route catalogue, generated KernelClient and the production
Kernel worker.

## Acceptance

Run the native Messaging suites through the shared check host with the migrated Kernel template. The native owner
covers durable history and erasure, the Web owner covers the mounted account journey, and the delivery owner covers
reconnect across API and delivery runtimes.

## External conditions

Live entry requires an individual Global Context `gate:messaging` grant. Publication on `dev` provides no public access.
