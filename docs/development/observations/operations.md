# Earlier results for build and deployment observations

[Earlier acceptance results](../continuous-improvement.md)

Read each observation against its named revision and environment. Check [current release scope](../../scope.md) before relying on an earlier result.

## CI-INFRA-01 · Bound native check snapshot history · verified

The coordinator owns the Git transfer path. A side branch merged into `dev` caused the same candidate to
pack 51,246 commits even though its development merge base was unchanged. On that exact candidate and
development revision, the bounded pack reduced the measured size from 248,800,118 to 70,274,761 bytes.
The isolated restore retained both tips, their unique merge base and the affected diff. The synthetic
regression also preserves a nonempty affected diff. Older candidate restore scripts retain the legacy
pack format. Managed B `mx6xi2m9-151f068d` staged a 70,343,828-byte bounded pack in 12.122 seconds, then ran
the native fixture and verified source, remote cleanup, transport reaping and frozen-worktree removal.

## CI-WEB-03 · Production Studio offline packaging · verified

The Studio owner published the isolated asset bundle in `3cc423b4f13d`. Host A `mx6twhgi-c7060138` passed the
production client and SSR build and started the packaged Web Worker. The Studio offline browser journey
remains open with CI-STUDIO-02.

## CI-AUTH-01 · Auth Worker startup · verified

Fix `648e29572b5f` passed the resolver regression and served local `/login` with HTTP 200.
Host B `mx6urq0a-21f82a7d` built the production Web Worker and started the Auth app in all three fixtures.
After both hosts received the pinned Chromium, B `mx6v86i7-d85806dd` completed real Hosted Book and Studio sign-ins.
The Reader case completed the 303 callback and reached its saved mobile destination.

## CI-SB-01 · Stable Storybook review links · verified

The existing coverage owner reproduced the catalogue-wide story identity failures. Keep one canonical review entry
across devices and themes, preserve published links, and retain device-specific checks outside review defaults.
The source is on `dev` through `39d974cb2e57`. The existing catalogue identity scanner passed six tests
with 21,222 assertions. BrowserOS opened all five published size-specific aliases for Messaging, Book
search and Library Progress. Each opened its canonical story and retained the expected viewport default.
An explicit viewport override was preserved on an old phone link.

## CI-SB-02 · Recover an opened preview after publication · verified

BrowserOS reproduced a blank Installed Reader preview when a deployment removed the earlier Story chunk.
A fresh visit to the same address succeeded under the new build. `406d1f245cc61` checks for a replacement
bootstrap on Vite preload or bootstrap errors, reloads the same preview address once, and leaves same-build
errors visible. The public `1ecffe968469` build passed five Chromium controls on 390- and 1280-pixel screens.
The stale lazy import and stale bootstrap recovered the same Library Story under controlled asset replacement.
The current-build and failed-retry controls stayed on the original Story and stopped without another reload.
[Published Storybook](https://github.com/rezics/rezics-next/actions/runs/47066790503)

## CI-WEB-02 · Base UI shim resolution · verified

Fix `306d0aca6974` places the React shim alias in the installed Vite top-level resolver and changes the shared
cache identity. The client startup and cache suites passed 15 tests against the installed resolver and optimizer.
