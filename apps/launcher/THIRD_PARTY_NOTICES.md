# REZICS Launcher Host notices

`rezics-launcher-host.exe` embeds the Bun runtime. Bun's license file lists its linked libraries and explains
how to rebuild Bun against a modified copy of JavaScriptCore and WebKit. [Bun source and license](https://github.com/oven-sh/bun/blob/main/LICENSE.md)

The REZICS Launcher source and its build configuration are available from the REZICS repository. To create the
host with a rebuilt Windows x64 Bun executable, run the following command in `apps/launcher` of the corresponding
REZICS checkout. Place the output beside `REZICS Launcher.exe` so it can find the installed resources.
[REZICS Launcher source](https://github.com/rezics/rezics-next/tree/main/apps/launcher)

```powershell
bun build scripts/packaged-host.ts --compile --compile-executable-path 'C:\rebuilt\bun.exe' --define REZICS_PACKAGED_LAUNCHER_HOST=true --no-compile-autoload-dotenv --no-compile-autoload-bunfig --outfile rezics-launcher-host.exe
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
