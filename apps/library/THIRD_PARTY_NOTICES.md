# REZICS Library Host notices

`rezics-library-host.exe` embeds the Bun runtime. Bun's license file lists its linked libraries and explains
how to rebuild Bun against a modified copy of JavaScriptCore and WebKit. [Bun source and license](https://github.com/oven-sh/bun/blob/main/LICENSE.md)

The REZICS Library source and its build configuration are available from the REZICS repository. To create the
host with a rebuilt Windows x64 Bun executable, run the following command in `apps/library` of the corresponding
REZICS checkout. Place the output beside `REZICS Library.exe` so it can find the installed resources.
[REZICS Library source](https://github.com/rezics/rezics-next/tree/main/apps/library)

```powershell
bun build scripts/packaged-host.ts --compile --compile-executable-path 'C:\rebuilt\bun.exe' --define REZICS_PACKAGED_LIBRARY_HOST=true --no-compile-autoload-dotenv --no-compile-autoload-bunfig --outfile rezics-library-host.exe
```

## Extension script runtime

The desktop and command-line hosts run a child process with QuickJS through `quickjs-emscripten-core` and
`@jitl/quickjs-singlefile-cjs-release-sync` version 0.32.0.

```text
quickjs-emscripten:
The MIT License

quickjs-emscripten copyright (c) 2019-2024 Jake Teton-Landis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


quickjs:
QuickJS Javascript Engine

Copyright (c) 2017-2021 Fabrice Bellard
Copyright (c) 2017-2021 Charlie Gordon

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

## Local video clips

Mediabunny 1.66.8, copyright (c) 2026-present, Vanilagy and contributors.
Distributed unmodified under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/).
[Source and build instructions](https://github.com/Vanilagy/mediabunny/tree/4a470008c6ec73c0ae614d7446e84374f78770ac)
and [published source package](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz).
