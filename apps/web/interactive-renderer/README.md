# Run an interactive Post

The [Main Web transport](../src/interactive/transport/index.ts) owns the session, admission calls and
private object read. This [separate Worker](../src/interactive/transport/renderer.ts) owns the only
browser response that can execute the approved output. Without an explicit renderer origin Web cannot
issue tickets. Configuring a renderer grants no account any access.

## Activate a pilot

1. Use a dedicated HTTPS host on a different registrable domain from every Website, Account and Kernel
   origin. Keep it free of sessions, other applications, third-party scripts, response rewriting and cache
   rules. Reserve a separate host for staging. Check DNS and certificate ownership with the operator.
2. Deploy a [Main Web release](../../../tools/release/README.md) with the
   [named service entrypoint](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/#named-entrypoints)
   and no renderer origin. Keep source and runnable objects in the same environment's private
   `MEDIA` bucket. Disable public R2 access. The renderer has no bucket, session or secret binding.
3. In the matching release checkout use the pinned `cf` in the target Cloudflare account. Supply
   `SITE_ORIGINS` as the same comma-separated Website origins as Main. Set `INTERACTIVE_RENDERER_ORIGIN`
   to the exact HTTPS origin with no port, trailing slash or path, and
   `INTERACTIVE_RENDERER_ENVIRONMENT` to `staging` or `production`. These are public routing values.
   Keep credentials in the operator's environment. From the repository root, prepare an isolated deployment.

   ```sh
   cd apps/web/interactive-renderer
   ../../../node_modules/.bin/cf deploy --dry-run
   ```

   Check the exact custom domain, disabled preview URLs and `DELIVERY` binding to
   `rezics-web-staging` or `rezics-web`, export `InteractivePostDelivery`. For an authorized rollout,
   run `../../../node_modules/.bin/cf deploy --prebuilt` in the same directory with the same inputs.
   Record the source revision and Worker version. Direct visits and unregistered origins should get 404.
4. Set the identical `INTERACTIVE_RENDERER_ORIGIN` in the private `main-web.json`. Increment
   `configRevision` and redeploy Main Web. A fresh routed page should include only the exact additional
   `/launch` endpoint in `frame-src` and `form-action`. Keep the pilot closed until the intended
   author, reviewer and reader have their own operation and exposure grants.
5. With a permitted account, check an approved Post on mobile and desktop with third-party cookies
   blocked. Check direct entry and client navigation, then stop and return to the text. Confirm that
   a second use of a ticket, session termination and a restriction before redemption all return no
   Post bytes. Repeat with an uninvited account and confirm no protected Post or source is visible.
   Keep request bodies, cookies, keys and ticket values out of logs and support records.

Disable new launches through the run gate. To withdraw the renderer remove `INTERACTIVE_RENDERER_ORIGIN`,
increment `configRevision` and redeploy Main Web before removing the isolated domain or rolling back to
an older Web archive. Verify the Website cannot issue or redeem a ticket. A previously delivered document
can continue until closed. Restore a compatible Worker version and repeat admission checks before reopening.

## Local stack

Follow [local setup](../../../docs/development/local-stack.md) with the ordinary private media store.
For the default ports use `INTERACTIVE_RENDERER_ORIGIN=http://localhost:3000 task dev` and open Web
at `http://127.0.0.1:3000`. Keep the two hostnames distinct and use the actual Web port for both.
The loopback listener dispatches the renderer host before site routing. The same framed POST and
ticket checks apply. The private native media port verifies the digest and length for the approved
runtime key. Hosted releases disable the local route. There is no development grant bypass.

## Isolation limits

The host accepts one readiness hint from its fresh sandboxed frame. No message grants identity,
navigation or API access. The renderer response independently enforces `sandbox allow-scripts`,
pins `frame-ancestors` to the issuing site and permits only measured scripts, measured styles and
embedded image, font and media data. The sandbox cannot recall delivered bytes, guarantee CPU or
memory limits, or prevent deceptive content and every self-navigation. Retain human review, host
stop controls and restricted author admission. See [transport costs and recovery](../docs/media.md#deliver-an-interactive-post).
