# Sharing activity while composing a reply

[Current contract](../../../services/kernel/src/presence/README.md)

The [Discourse Presence plugin](https://github.com/discourse/discourse/blob/main/plugins/discourse-presence/plugin.rb)
checks access to reply and edit channels. Its
[PresenceChannel](https://github.com/discourse/discourse/blob/main/lib/presence_channel.rb) separates clients,
users and expiry. [Who's Online](https://meta.discourse.org/t/discourse-whos-online/52345)
addresses a different reader question about recent site activity. These are source and product
references. They do not establish what a REZICS Realm member has consented to share.

A reader can open the same discussion twice and switch to a phone. Closing one tab should
remove only its contribution. A revoked membership must hide a name even if an old client is
still sending activity. These cases require a separate account audience decision over expiring
client contributions. Redis documents [at-most-once delivery](https://redis.io/docs/latest/develop/pubsub/)
for its notifications. A lost notification must be recoverable from a snapshot or the native
message cursor. None of these sources establishes production capacity for this deployment.
