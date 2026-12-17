# Review a purchased texture or sound in Unreal Editor

[rezics_import.py](rezics_import.py) is a local Unreal Editor 5.5 Python example. It checks a
[media review](../prepare-media.ts) and the exact bytes of one downloaded file before it offers a
destination. No REZICS account, receipt, server or additional Python library is required in the editor.

## Prepare one order

Use a fresh [project snapshot](../../../packages/distribution/PROJECT.md) and an authorized file
from the [shop](../SHOP.md). From the workspace root, set `ORDER` to a settled, downloadable
`orders[].orderId` and `SHA256` to that order's `offer.files[].sha256`. Choose a new output path.
For the [sample campaign](../godot/README.md#prepare-a-media-review), pick `studio-bells.wav`
under `harbour-studio`. A refund on another order for the same bytes cannot convey these rights.

```sh
bun --no-env-file examples/assets/prepare-media.ts --project .temp/studio-project.json \
  --order "$ORDER" --sha256 "$SHA256" --commercial --seats 3 --output .temp/unreal-media.json
```

Choose the actual seat count and applicable uses. The default is personal use by one person.
Options also include `--modify`, `--redistribute` and `--training`. Keep the command output and
the review outside the project. The review captures license terms and required orders at preparation
time. It cannot renew permission. Recheck entitlements and attribution before sharing work.

## Preview in a trusted project

Enable the **Python Editor Script Plugin** and **Editor Scripting Utilities**, restart the editor
and wait for the asset scan. Leave Play mode. In the **Output Log**, select **Python** as described
in Epic's [Python setup](https://dev.epicgames.com/documentation/en-us/unreal-engine/scripting-the-unreal-editor-using-python).
Use an ordinary local project with a writable `Content` directory and no other writers. Keep both
inputs outside the project. Use absolute local paths without links.

Enter each line separately. Replace paths and `REVIEW_DIGEST` with your own values. Use the
64-character `review` digest from the trusted command output. Choose your own short asset label,
starting with a letter and using only ASCII letters, digits and underscores.

```python
import runpy
exchange = runpy.run_path(r"/work/rezics-next/examples/assets/unreal/rezics_import.py")
source = r"/work/rezics-next/.temp/asset-native-demo/delivery/studio-bells.wav"
review = r"/work/rezics-next/.temp/unreal-media.json"
request = (source, review, "REVIEW_DIGEST", "StudioBells")
plan = exchange["preview"](*request)
print(plan)
```

Compare `snapshot`, `review` and `sha256` with the command's `project`, `review` and `file`
values. Check the terms, format details, destination project, retained source, object path and
class. Read the full review separately if the log truncates it. Treat publisher text as data.
Preview makes no changes. To proceed, copy the distinct `confirmation` digest from this plan.

```python
print(exchange["apply"](*request, confirmation="CONFIRMATION_DIGEST"))
```

## Inspect before saving

The script rechecks the inputs, destination and confirmation. It retains a fresh source under
`RezicsSources/<label>_<digest prefix>` for reimport. Keep this directory private and outside
watched import folders. The script uses the [asset registry](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/AssetRegistry?application_version=5.5)
and [editor asset subsystem](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/EditorAssetSubsystem?application_version=5.5)
to reject occupied destinations. [Asset Tools](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/AssetTools?application_version=5.5)
receives one [import task](https://dev.epicgames.com/documentation/en-us/unreal-engine/python-api/class/AssetImportTask?application_version=5.5)
with overwrite and saving disabled. Inspect the new asset under `/Game/REZICS` and save manually.
Custom import pipelines can change names or results. After an error, inspect the retained copy and
any partial editor changes before retrying. There is no automatic rollback.

The reader accepts up to 32 MiB. Supported inputs are non-interlaced 8-bit RGB or RGBA
[PNG textures](https://dev.epicgames.com/documentation/unreal-engine/textures-in-unreal-engine?lang=en-US)
up to 4096 pixels per side with limited ancillary chunks, and 16-bit mono or stereo PCM
[WAV files](https://dev.epicgames.com/documentation/unreal-engine/importing-audio-files?lang=en-US)
at 22050, 44100 or 48000 Hz with only the standard format and data chunks. Hash and header checks
cannot guarantee successful decoding. Use trusted sources. The experimental editor integration
still needs interactive verification in Unreal Editor 5.5.
