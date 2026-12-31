# Run a REZICS Telegram bot

One deployment serves multiple Telegram groups and private chats. Its operator owns a Telegram bot and a REZICS automated Actor. Publishing as a writer requires a limited grant. Groups can also enable explicit public posts as the bot, including contributions the sender can claim later. Reading public Posts works without a member grant.

The command menu, consent prompts and cards use Simplified Chinese for Chinese Telegram clients and English otherwise. Links open the matching supported Web locale, including Traditional Chinese. An explicit /watch saves the requesting member’s language for that subscription. Sharing the same discussion later leaves its language and schedule unchanged.

## Set up a deployment

Use the repository root as the build context. The commands below keep local development files in the primary checkout’s private directory. For a server, use a separate private directory outside the checkout. Keep the state on a persistent local disk.

```sh
umask 077
export BOT_HOME="$PWD/.temp/.vault/telegram"
mkdir -p "$BOT_HOME/secrets" "$BOT_HOME/state"
cp -n services/bot/.env.example "$BOT_HOME/bot.env"
docker build --file services/bot/Dockerfile --tag rezics-telegram .
```

1. Create a dedicated bot with [@BotFather](https://t.me/BotFather) and save its token as the only line in `$BOT_HOME/secrets/telegram-token`. Allow groups. Keep [privacy mode](https://core.telegram.org/bots/features#privacy-mode) on for explicit commands and card replies. Use one long-poll consumer per token. Remove any existing webhook for this bot before starting. [Telegram update delivery](https://core.telegram.org/bots/api#getupdates)
2. Sign in to Auth as the automated Actor’s operator. Open **Publishing keys** on the creation receipt or the operator’s account review. Set `OPERATOR_VERSION` to the last argument of the displayed command. Generate a new key **once** with the command below. Register only its public output on the automated Actor following [automated publisher setup](../../packages/client/README.md#automated-publisher-setup). Use a dedicated account and key for each deployment. An existing installation should reuse its enrolled key. The key reader requires a regular file with owner-only permissions such as `0600`.
3. Edit `$BOT_HOME/bot.env`. Set `REZICS_ACCOUNT_ID` to the automated Actor’s UUID. Confirm that the Auth, Kernel and Web origins point at the same REZICS installation with publishing grants enabled. The example names the main site. Local loopback HTTP is supported. A container’s loopback points inside that container.
4. Start the service with the two secret files mounted read-only and a writable state directory. The process needs outbound HTTPS. It installs the Telegram command menu and starts polling. Opening a port or configuring an AI provider is unnecessary.

```sh
docker run --rm --user "$(id -u):$(id -g)" \
  --mount "type=bind,src=$BOT_HOME/secrets,dst=/run/secrets" \
  rezics-telegram bun /srv/publisher-key.js /run/secrets/account-key "${OPERATOR_VERSION:?read the version in Publishing keys}"
```

After enrolling the public key and configuring the account, run the service.

```sh
docker run --detach --name rezics-telegram --restart unless-stopped \
  --user "$(id -u):$(id -g)" \
  --env-file "$BOT_HOME/bot.env" \
  --mount "type=bind,src=$BOT_HOME/secrets,dst=/run/secrets,readonly" \
  --mount "type=bind,src=$BOT_HOME/state,dst=/var/lib/rezics-bot" \
  rezics-telegram
```

For a native installation use the repository’s Bun version. Run `bun install --frozen-lockfile --filter @rezics/bot`. The equivalent key generator is `bun packages/client/src/publisher-key.ts "$BOT_HOME/secrets/account-key" "$OPERATOR_VERSION"`. In the environment file set `REZICS_ACCOUNT_KEY_FILE`, `TELEGRAM_BOT_TOKEN_FILE` and `BOT_DATABASE` to absolute host paths. Start with `bun --env-file="$BOT_HOME/bot.env" services/bot/src/main.ts`. A secret manager can supply `TELEGRAM_BOT_TOKEN` directly when `TELEGRAM_BOT_TOKEN_FILE` is unset.

The automated Actor is the accountable operator of this installation. Anyone controlling its key can publish within **all** grants issued to it, including outside Telegram. Give a group that needs its own publishing identity a dedicated deployment. A deployment can serve many groups with independent subscriptions. Telegram membership never grants access to private REZICS material.

## First discussion

In groups, use the bot’s actual username, for example `/settings@MyReadingBot on global`. [Telegram privacy mode](https://core.telegram.org/bots/faq#what-messages-will-my-bot-get) affects delivery of bare commands. The examples below omit the username.

1. A group admin adds the bot, allows it to send messages and sends `/settings on global`. For a public Realm, replace `global` with its publication place UUID. Group publishing starts off. `/settings` shows the current choices.
2. Each writer opens the bot **privately** and sends `/connect`. Follow the link to REZICS Settings. Verify the automated Actor, its operator, the exact destination, permissions and expiry. Choose only the authority needed. Use the same place the group selected. A Thread-specific grant supports replies there.
3. Within 15 minutes paste the `/connect accountId.grantId` command from REZICS back into the same private conversation. Only the direct grant issued to this deployment can complete its random pairing challenge. A successful pairing replaces your previous grant and clears your pending posts and automatic publishing choices for this bot.
4. Send `/thread Reading together | Which passage changed your interpretation?` in the group. A newline can replace the separator. A single line without a separator supplies both title and text. The bot returns a public card with an exact REZICS link.
5. Reply to that card with `/reply The last paragraph changed my mind.` A second reader can reply on the website. The bot follows new public replies and quotes the corresponding Telegram card when it still has a local match. Replying to the returned card targets that exact Post.

**Trust the operator before issuing a grant.** The operator controls software with the granted publishing authority. `/disconnect` in private removes this bot’s local pairing, pending publications and automatic opt-ins. Revoke the grant in REZICS Settings to withdraw authority at the server. Neither action erases already published Posts. Never give the bot your password, account key or a sign-in token.

The private confirmation and private `/settings` check the live grant and show the exact author account ID, permitted commands, destination, expiry and a direct link to manage access. Check the author before sending. Changing the pairing discards queued confirmations for the previous author. Group settings never show someone’s private pairing.

## Read, share and subscribe

| Command                                          | Result                                                                                                                                                                        |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/share LINK`                                    | Show the exact public Post or the Thread opening. Follow new replies in that Thread in private, or in an enabled group at its configured place when automatic follows are on. |
| `/read LINK`, `/read` or `/parent`               | Read a longer preview or the direct parent. Without a link, reply to a mapped message. Follow the website link for the full document.                                         |
| `/reply LINK Text`                               | Publish to that exact Post. When replying to a mapped message, use `/reply Text` instead.                                                                                     |
| `/watch LINK live`                               | Receive new replies from the whole Thread. `daily` and `weekly` select digests. Live is the default. Reply to a card with `/watch daily` to change cadence.                   |
| `/watch place:global daily`                      | Follow new discussions in the general forum. `place:UUID` selects a Realm and `subject:UUID` selects a Subject.                                                               |
| `/subscriptions`, `/digest` or `/unwatch NUMBER` | List this chat or topic’s subscriptions, request a digest of pending updates, or remove one subscription.                                                                     |

In private or in a group with publishing enabled, a single plain REZICS link also works as `/share`. A bot with [privacy mode](https://core.telegram.org/bots/faq#what-messages-will-my-bot-get) may only receive explicit commands or replies to its messages. Reply with `/reply Text` to the original share or to its card. Only marked bot cards qualify for automatic card replies.

Use links from this deployment’s website. A Thread UUID, `thread:UUID` and `post:UUID` also work. An explicit Post must belong to the Thread in the link. The bot never fetches a user-supplied URL. Private chats accept publishing commands explicitly. Plain private messages do not publish.

Only current Telegram admins can use group subscription and settings commands. Members can trigger automatic follows where an admin enabled them. A group may follow public sources independently of its publishing place. `/settings follow off` prevents new automatic follows from shares and publications. Existing subscriptions continue. `/settings merge off` keeps short messages separate. Use `on` to reverse either setting. `/settings off` removes group settings, subscriptions, local mappings, consent and pending work before changing place.

## Allow claims across groups

Follow the [writer’s steps](../../docs/products/community/posts.md#claim-a-telegram-post) to try the flow.
The same REZICS deployment can collect a writer’s explicit contributions from multiple groups.
The existing `/relay` command always omits sender attribution, including for old posts.

1. Register [Telegram Login](https://core.telegram.org/bots/telegram-login) for the site. Use
   the HTTPS Web origin and one exact redirect such as `https://example.org/en/external-identities`.
   Configure Kernel with `TELEGRAM_LOGIN_CLIENT_ID`, `TELEGRAM_LOGIN_CLIENT_SECRET`,
   `TELEGRAM_LOGIN_REDIRECT_URI`, the bot's REZICS UUID in `TELEGRAM_PUBLISHER_ACCOUNT`
   and its operator's UUID in `TELEGRAM_PUBLISHER_OPERATOR`. Supply `EXTERNAL_IDENTITY_KEY`
   as 32 random bytes in lowercase hexadecimal. Keep both secrets in Kernel's private configuration.
   Preserve the key through restores. Replacing it breaks matching for pending posts and future links.
   Keep callback queries, cookies, authorization headers and request bodies out of logs.
2. Kernel needs HTTPS access to `oauth.telegram.org` for the code exchange and signing keys.
   Telegram Login uses PKCE and the `openid profile` scopes. Kernel checks the signed issuer,
   audience, lifetime and numeric Telegram user ID. The bot token cannot authorize a link.
   Missing configuration disables enrollment and new links. Existing links can still be removed.
3. Obtain each group’s negative ID with `/settings id`. Set `BOT_CONTRIBUTION_CHATS`
   to those comma-separated IDs in the bot environment. Restart the deployment. A group admin
   enables a publishing place, then sends `/settings contributions on`.
4. Only `/contribute public` enrolls a post. The bot submits the numeric sender ID privately
   to Kernel, which stores a keyed reference. The public post omits Telegram and group details.
   No account pairing, model review or message merging applies. `/claim` in a group links
   to a private chat. In private, it opens the ordinary sign-in or registration journey on Web.
5. An admin can use `/settings contributions off` or the operator can remove the group from
   the list and restart. This cancels queued contributions. Existing public posts and their
   claim rights remain. Publishing under a writer's account still requires `/connect`.

The pre-release SQLite jobs table now permits explicit contributions. For installations using
the previous constraint, keep contributions disabled and drain pending work with the previous
version before switching. Preserve the complete private store and replay state. Never reset
an installed database or discard consent, pending jobs or offsets to enable this option.
Enable contributions only on a compatible store. With the group list configured, the bot
checks the installed queue before it changes state or consumes any updates. If it refuses
the queue, unset `BOT_CONTRIBUTION_CHATS` and restart with the existing store.

## Publish as a group

For a group that wants to let members post as its own automated Actor without a personal grant, use a dedicated bot and review the moderation responsibility with its operator. Relay is off by default. The operator can designate **one** group for this Actor.

1. A current Telegram admin sends `/settings id` in the group. The bot writes the numeric ID in that chat.
2. The operator sets `BOT_RELAY_CHAT` to that exact negative number and restarts the deployment. An admin enables a place with `/settings on global` or `/settings on PLACE_ID`, then sends `/settings relay on`.
3. Any member may now send `/relay Title | Text` or reply to a marked card with `/relay Text`. Each is one public post under the bot’s own identity, labeled “Shared from Telegram”. The group and sender are omitted. The bot never uses relay for `/thread`, `/reply`, plain messages or a failed personal grant.
4. An admin can use `/settings relay off` to cancel queued relay writes. Removing `BOT_RELAY_CHAT` and restarting withdraws the operator’s approval. Neither step removes already published Posts.

When Telegram [upgrades a group to a supergroup](https://core.telegram.org/bots/api#message), its ID changes.
The migration service message retires the old group's pending posts, subscriptions, settings,
mappings and message opt-ins. An admin must enable the new group. If using group relay, ask
the operator to update the configured chat ID. Individual private account pairings are unchanged.

## Optional automatic publishing

- `/replies on` allows **your** plain replies to marked REZICS discussion cards in this group or topic to publish publicly. `/replies off` stops this. A reply to an ordinary person or to a digest does not select a card.
- For continuous sync, an admin chooses a dedicated topic in a public, unprotected Telegram forum and sends `/topic LINK`. The bot must be able to receive plain messages, either as a Telegram administrator or with privacy mode disabled. Decide whether the operator should see that traffic before granting broader access. [Telegram bot features](https://core.telegram.org/bots/features#privacy-mode)
- `/post Text` explicitly replies to the linked Post. For automatic publishing, review `/join` and confirm with `/join public` in that topic. This also enables marked card replies. Your new top-level text goes to the linked Post. Replies to already mapped messages stay under the corresponding Post. Unmapped replies and other discussions are skipped.
- `/leave` cancels pending automatic messages and stops both automatic choices for you here. `/topic off` clears everyone’s opt-ins, subscriptions, queued work and mappings in that topic. The bot checks current public forum status again before automatic publication. Changing a linked topic requires fresh opt-in.

The bot ignores forwarded messages, bots, anonymous senders, edited updates, attachments and outside replies. It skips protected text, spoilers and hidden links for publication. Public writes carry the selected REZICS author, place or exact parent, and authored text using the normal website licence. Telegram IDs, usernames, chat titles, quoted source text, private pairing data and message links are never appended. Keep private material out of text you choose to publish.

## Combine short replies

By default, consecutive short replies to the exact same parent can form a single Post. A member can
choose `/merge off` here or return to the eight-second rule with `/merge on`. The admin's
`/settings merge off` overrides both regular and smart merging.

To let writers split unrelated thoughts with a model, run [Ollama in local-only mode](https://docs.ollama.com/faq#how-do-i-disable-ollamas-cloud-features)
with `OLLAMA_NO_CLOUD=1` in the **Ollama server** environment. Install a local model and set
`BOT_MERGE_MODEL` to its name in the bot's environment. The [chat endpoint](https://docs.ollama.com/api/chat)
must be at `http://127.0.0.1:11434` in the bot's network namespace. A container can share the
network namespace of a dedicated local Ollama container. Keep provider logs private and avoid prompt logging.

Each paired writer can inspect `/merge` and enable `/merge smart on` here. Only the two eligible texts
go to the local model, before publication. The model can veto a merge by returning a Boolean
[structured decision](https://docs.ollama.com/capabilities/structured-outputs). The bot never uses
model-generated prose. If the request takes longer than 1.5 seconds, the deployment exceeds 20 model
calls per minute, or the response is invalid, those messages stay separate. Changing the configured
model clears smart consent. Relay posts, claimable contributions, unpaired traffic and ordinary private messages never enter
this flow. With no model configured there are no inference requests.

## Delivery and recovery

- One SQLite writer owns `BOT_DATABASE`. The file is bound to the Telegram bot identity, automated Actor, Web origin and Kernel origin. Stop the service before copying its private state directory, including any SQLite side files. Protect it like a credential. It contains private chat and account mappings, short-lived pairing challenges, queued publication text, settings and subscription checkpoints. Removing the database loses consent and replay protection.
- The bot commits each Telegram offset with the local change. Consecutive replies of at most 280 characters may combine for eight seconds, up to six messages and 1,400 characters. The author, grant, chat, topic, intent and exact parent must match. Newlines preserve the original order. `/cancel` drops your pending, unattempted messages here. Telegram edits and deletions do not modify REZICS.
- Publication retries reuse the exact saved Document and idempotency key. The bot rechecks the applicable personal grant or group approval and the guest-readable destination on every attempt. Losing a grant never substitutes the bot’s identity. After a prolonged failure, check REZICS before manually resending.
- Place and Subject watches use first publication time. A discussion drafted before a subscription qualifies when first published afterwards. An opening without a usable publication time is skipped without stopping pagination. Old pins never end the ordinary scan.
- Live polling targets 45 seconds per source. Digests collect candidate IDs about every 15 minutes. The bot pages through busy discussions and rechecks anonymous visibility before sending any excerpt. One digest message contains up to five items. Under load, later batches wait for Telegram’s [delivery limits](https://core.telegram.org/bots/faq#how-do-i-avoid-hitting-limits). A room can follow 12 sources, a chat up to 64.
- Every successful Telegram card records its exact Post. Message mappings and duplicate suppression expire after 90 days. An expired mapping can be restored with `/share LINK`. Posted Telegram copies may survive later website withdrawal. Telegram’s [sendMessage](https://core.telegram.org/bots/api#sendmessage) has no client idempotency key. A lost delivery acknowledgement may repeat a notification.
- Startup failures report a provider and status without message contents or tokens. For Telegram 409, check the webhook and other consumers. For a grant refusal, compare the configured Actor, place and action with the writer’s private `/settings`. For missing plain messages, check privacy mode, public topic status and that writer’s local consent.

[Delivery regressions](test/bridge.test.ts) exercise the real SQLite queue and Kernel HTTP adapter with in-process provider responses. They cover private claim binding, replay after a lost write, exact parents in both directions, automatic consent, withdrawal and digest visibility.
