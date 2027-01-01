# Withdraw a profile listing before browser Back

Profile Web owns the anonymous overview and named Collection view. Follow
[Accounts](../../areas/accounts.md) and the [shared return sample](../../../apps/web/tests/native/README.md#shared-return-sample).

Use the [native case](../../../apps/web/tests/native/README.md#persisted-back-observation)
only with a browser that restores a no-store document with no-store Fetch or XHR
and normal locale cookie renewal. Keep production reads, disclosure, caching and
the prebuilt client intact.

An owner withdraws a listing after an anonymous visitor leaves the page. Confirm
a fresh anonymous read excludes it. On physical Back, require the original document
and a trusted persisted pageshow. The listing and Next cursor must disappear.
Check the independently public Collection still opens. A reload tests cold return
only. Record the exclusion reason and leave restoration inconclusive.
