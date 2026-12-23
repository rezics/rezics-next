"""Publish checked pins or track a failed Stable run using GitHub Actions."""

import json
import os
import re
import subprocess
import sys

from check import PLATFORMS, ROOT, TAGS, fetch, version

MARKER = "<!-- rezics-next:browser:chromium-stable -->"
COMPONENTS = "<!-- rezics-next:browser:components -->"
ANDROID_BUILDS = {"android-arm64": "arm64", "android-x86_64": "x64"}
REPO = os.environ["GITHUB_REPOSITORY"]
BASE = os.environ["GITHUB_SHA"]
URL = f"{os.environ['GITHUB_SERVER_URL']}/{REPO}"
RUN = (
    f"{URL}/actions/runs/"
    f"{os.environ['GITHUB_RUN_ID']}/attempts/{os.environ['GITHUB_RUN_ATTEMPT']}"
)


def api(path, method="GET", *, paginate=False, **payload):
    command = ["gh", "api", f"repos/{REPO}/{path}", "--method", method]
    if paginate:
        command.extend(["--paginate", "--slurp"])
    if payload:
        command.extend(["--input", "-"])
    result = subprocess.run(
        command, input=json.dumps(payload) if payload else None,
        text=True, stdout=subprocess.PIPE, check=True,
    )
    data = json.loads(result.stdout)
    return [item for page in data for item in page] if paginate else data


def details(report):
    releases = ", ".join(f"{p} `{v}`" for p, v in report.get("releases", {}).items())
    lines = [
        f"[Workflow log]({RUN}) · dev `{BASE}` · pin `{report.get('pin', 'unknown')}`",
        f"ChromiumDash Stable results — {releases or 'unavailable'}",
    ]
    if candidate := report.get("candidate"):
        lines.append(f"[Source tag {candidate}]({TAGS}{candidate}) · expected `{report['revision']}`")
    return "\n\n".join(lines)


def flag(name):
    with open(os.environ["GITHUB_OUTPUT"], "a") as stream:
        print(f"{name}=true", file=stream)


def ensure_branch(branch, candidate, title):
    # Create the pin commit before exposing its ref. Never push over an existing branch.
    ref = f"refs/heads/{branch}"
    refs = api(f"git/matching-refs/heads/{branch}")
    existing = next((r["object"]["sha"] for r in refs if r["ref"] == ref), None)
    base = api(f"git/commits/{BASE}")
    tree = api(
        "git/trees", "POST", base_tree=base["tree"]["sha"],
        tree=[{"path": "browser/chromium.pin", "mode": "100644", "type": "blob", "content": candidate + "\n"}],
    )
    if existing:
        commit = api(f"git/commits/{existing}")
        if commit["tree"]["sha"] != tree["sha"] or [p["sha"] for p in commit["parents"]] != [BASE]:
            raise RuntimeError(f"Inspect {branch}. Its base or contents differ from this proposal.")
        return
    commit = api("git/commits", "POST", message=title, tree=tree["sha"], parents=[BASE])
    api("git/refs", "POST", ref=ref, sha=commit["sha"])


def browser_revision(ref):
    return api(f"commits?sha={ref}&path=browser&per_page=1")[0]["sha"]


def propose(report):
    releases = report["releases"]
    candidate = max((releases[p] for p in PLATFORMS), key=version)
    if report["candidate"] != candidate:
        raise ValueError("Unexpected Stable candidate")
    pin = (ROOT / "chromium.pin").read_text().strip()
    if report["pin"] != pin or version(candidate) <= version(pin):
        raise ValueError("Invalid pin advance")
    current = api("git/ref/heads/dev")["object"]["sha"]
    if current != BASE and browser_revision(current) != browser_revision(BASE):
        raise RuntimeError("Browser sources changed on dev. Start a new run at the latest commit.")

    branch = f"codex/browser-chromium-{candidate}"
    owner = REPO.split("/")[0]
    pulls = api(f"pulls?state=all&base=dev&head={owner}:{branch}", paginate=True)
    if pulls:
        print(f"Already proposed ({pulls[0]['state']}) {pulls[0]['html_url']}")
        return

    title = f"BROWSER-2 Update REZICS Browser to Chromium Stable {candidate}"
    ensure_branch(branch, candidate, title)
    body = f"""{details(report)}

The ordered patches applied in the sparse source check. Replay with
`python3 browser/tools/browser.py check --version {candidate}`.

- [ ] Review upstream changes, especially any platform lag shown above.
- [ ] Sync, build and smoke-test Linux, Windows, macOS and Android using [the update guide]({URL}/blob/dev/browser/docs/updates.md).
- [ ] Resolve superseded update PRs and merge manually after review.
"""
    pull = api("pulls", "POST", title=title, body=body, base="dev", head=branch, draft=True)
    flag("created")
    print(pull["html_url"])


def open_issues():
    return {
        (i["body"] or "").partition("\n")[0].strip(): i["number"]
        for i in api("issues?state=open&creator=github-actions%5Bbot%5D&per_page=100", paginate=True)
        if "pull_request" not in i and i["user"]["login"] == "github-actions[bot]"
    }


def publish(issues, marker, title=None, body=None):
    number = issues.get(marker)
    if title is None:
        if number:
            api(f"issues/{number}", "PATCH", state="closed", state_reason="completed")
        return
    fields = {"title": title, "body": marker + "\n" + body}
    result = api(f"issues/{number}", "PATCH", **fields) if number else api("issues", "POST", **fields)
    print(result["html_url"])


def matrix_jobs(run):
    jobs = api(f"actions/runs/{int(run)}/jobs?filter=latest&per_page=100")["jobs"]
    return [job for job in jobs if job["name"].startswith("components (")]


def missed_matrix():
    # A hosted runner can fail to acquire a job. GitHub may skip even the
    # final tracker in that case. Recover at the next scheduled opportunity.
    runs = api("actions/workflows/chromium-stable.yml/runs?branch=dev&status=completed&per_page=10")
    for run in runs["workflow_runs"]:
        if (run["event"] not in ("schedule", "workflow_dispatch") or run["conclusion"] == "cancelled"
                or run["id"] >= int(os.environ["GITHUB_RUN_ID"])):
            continue
        if run["conclusion"] != "failure":
            return False
        jobs = matrix_jobs(run["id"])
        if any(job["conclusion"] not in ("success", "skipped") for job in jobs):
            print(f"Retrying the incomplete matrix from {URL}/actions/runs/{run['id']}")
            return True
        return False
    return False


def components(report):
    issues = open_issues()
    jobs = matrix_jobs(os.environ["GITHUB_RUN_ID"])
    failed = [job for job in jobs if job["conclusion"] != "success"]
    if os.environ["COMPONENTS"] == "success" and jobs and not failed:
        return publish(issues, COMPONENTS)
    problems = []
    for job in failed:
        result = job["conclusion"] or "incomplete"
        if not job.get("runner_name") and not job.get("steps"):
            result = "no runner acquired"
        problems.append(f"- [{job['name']}]({URL}/actions/runs/{int(job['run_id'])}/job/{int(job['id'])}) — {result}")
    summary = "\n".join(problems) or "The workflow did not confirm a complete platform matrix."
    publish(issues, COMPONENTS, "REZICS Browser component build incomplete", f"""{details(report)}

{summary}

For an unassigned runner, inspect the job annotations and retry when capacity returns.
The next scheduled run retries an open component issue. A missing runner provides no compiler result.

Inspect the failed platform jobs. Reproduce on the same OS with
`python3 browser/tools/browser.py hosts`. For Workspace or Vault failures, follow the
[prerequisites]({URL}/blob/{BASE}/browser/README.md) and run
`python3 browser/tools/browser.py components` and its `--android` variant on Linux.

This stage compiles the product inputs independently of Chromium. Repair the failing input,
then start Chromium Stable on the updated dev branch. Only a successful matrix closes this issue.
Leave progress in comments. Another failed run updates this description.
""")


def native(report):
    source, upstream, tag = report["source"], report["upstream"], report["tag"]
    target, outcome = report["target"], report["outcome"]
    build = target.removesuffix("-startup")
    startup = build != target and build in ANDROID_BUILDS
    fedora = target == "fedora-upgrade"
    upgrade = fedora or target in ("linux-upgrade", "mac-upgrade", "win-upgrade", "android-upgrade")
    key = f"{target}:{tag}"
    if upgrade:
        cpu, before, baseline = report["cpu"], report["previous_tag"], report["previous_source"]
        cpus = ("x86_64", "arm64") if target == "android-upgrade" else ("x86_64", "amd64", "arm64", "aarch64")
        stages = {"workspace": "Workspace", "account": "REZICS Account", "vault": "Vault"}
        if fedora:
            cpus = ("x86_64", "aarch64")
            stages.update(credits="Chromium credits", removal="package removal", agents="agent isolation and approval")
            release, first = report["release"], report["previous_release"]
            if (not all(re.fullmatch(r"[1-9][0-9]{0,9}", n) and int(n) <= 2147483647 for n in (first, release))
                    or (before == tag and int(first) >= int(release))):
                raise ValueError("Invalid Fedora release pair")
        if (outcome not in stages and outcome != "upgraded"
                or cpu not in cpus
                or version(before) > version(tag) or (not fedora and before == tag and baseline == source)
                or not re.fullmatch("[a-f0-9]{40}", baseline)):
            raise ValueError("Invalid upgrade report")
        if baseline != BASE and api(f"compare/{baseline}...{BASE}?per_page=1")["status"] != "ahead":
            raise ValueError("The baseline is outside the published dev history")
        key += f":{cpu}:{before}:{baseline}"
        if fedora:
            key += f":{first}"
    elif startup:
        if outcome not in ("launch-timeout", "tab-crash", "app-crash", "restore-error", "ready"):
            raise ValueError("Invalid startup report")
    elif target not in ("linux", "win", "mac", *ANDROID_BUILDS) or outcome not in (
            "sync", "patches", "components", "generation", "compilation", "hosts", "archive", "built"):
        raise ValueError("Invalid native build report")
    version(tag)
    if not all(re.fullmatch("[a-f0-9]{40}", sha) for sha in (source, upstream)):
        raise ValueError("Expected full commit IDs")
    if source != BASE and api(f"compare/{source}...{BASE}?per_page=1")["status"] != "ahead":
        raise ValueError("The reported source is outside the published dev history")
    if fetch(f"{TAGS}{tag}?format=JSON")["commit"] != upstream:
        raise ValueError("Reported revision does not match the upstream tag")
    print(f"Builder reported {target} {tag} ({upstream}) on {source}: {outcome}")
    marker = f"<!-- rezics-next:browser:native:{key} -->"
    issues = open_issues()
    if number := issues.get(marker):
        body = api(f"issues/{number}")["body"]
        previous = re.search(r"^Product commit `([a-f0-9]{40})`", body, re.M)
        if not previous:
            raise ValueError("Preserve the manually edited issue for review")
        prior = previous.group(1)
        if fedora:
            rpm = re.search(r"^Fedora release `([1-9][0-9]{0,9})`", body, re.M)
            if not rpm or int(rpm[1]) > int(release) or (rpm[1] == release and prior != source):
                raise ValueError("Preserve a newer, ambiguous or manually edited Fedora issue")
        if prior != source and api(f"compare/{prior}...{source}?per_page=1")["status"] != "ahead":
            raise ValueError("A newer or unrelated build owns the issue")
    if outcome in ("built", "ready", "upgraded"):
        return publish(issues, marker)
    if upgrade:
        stage = stages[outcome]
        if fedora:
            return publish(issues, marker, f"REZICS Browser Fedora {cpu} · {stage} failed on {tag}-{release}",
                           f"""Product commit `{source}` · [Chromium {tag}]({TAGS}{tag}) `{upstream}`
Fedora release `{release}` · {cpu}

The [installed browser check]({RUN}) verified both signed packages and found a failure
in **{stage}**. The baseline was `{before}-{first}` on product commit `{baseline}`.

1. Reproduce with the same [local Fedora snapshots]({URL}/blob/dev/browser/docs/fedora.md#rehearse-an-update).
2. Inspect the local logs. Keep keys, profiles, browser data and package files off GitHub.
3. Publish the repair on dev and increase the candidate release number when rebuilding this tag.
   Report a successful Fedora upgrade from the same baseline on this architecture to close the issue.
""")
        platform = target.removesuffix("-upgrade")
        guide = "android.md#check-an-apk-upgrade" if platform == "android" else "updates.md#desktop-profile-upgrades"
        return publish(issues, marker, f"REZICS Browser {platform} {cpu} · {stage} failed after upgrade to {tag}",
                       f"""Product commit `{source}` · [Chromium {tag}]({TAGS}{tag}) `{upstream}`

The [upgrade check]({RUN}) reopened a disposable local profile successfully on the baseline
and failed at **{stage}** on the candidate. Inspect the local failure before changing the product.

1. Use trusted {platform} {cpu} archives. The baseline used product `{baseline}` with Chromium `{before}`.
2. Follow the [profile upgrade instructions]({URL}/blob/dev/browser/docs/{guide})
   to check the same pair with a fresh, fictional profile. Keep browser profiles and logs local.
3. Publish the fix on dev and report the new result with the same baseline, target and Chromium tag.

Only a successful profile upgrade from that baseline closes this issue automatically.
""")
    android = f" --android --android-cpu {ANDROID_BUILDS[build]}" if build in ANDROID_BUILDS else ""
    if startup:
        abi = build.removeprefix("android-")
        reason = {
            "launch-timeout": "Activity Manager timed out",
            "tab-crash": "the first tab crashed",
            "app-crash": "the main browser process crashed",
            "restore-error": "the restored new tab kept the internal URL as its title",
        }[outcome]
        return publish(issues, marker, f"REZICS Browser Android {abi} on Chromium {tag} · {reason}",
                       f"""Product commit `{source}` · [Chromium {tag}]({TAGS}{tag}) `{upstream}`

A [native emulator run]({RUN}) reported that {reason}. Check host load and the local device logs.
The report includes no device identifiers, UI contents or log excerpts.

1. Use a clean checkout of the recorded product commit and a disposable {abi} emulator.
2. Run `python3 browser/tools/candidate.py --version {tag}{android}` to reproduce the APK.
3. Follow the [startup check]({URL}/blob/dev/browser/docs/android.md#check-a-fresh-launch)
   with the new local receipt and a clean emulator. Publish changes on dev before reporting.

Use the current startup checker on dev to confirm both the first launch and a cold restart
for the same architecture and Chromium tag before reporting success.
""")
    publish(issues, marker, f"REZICS Browser {target} build blocked on Chromium {tag} during {outcome}",
            f"""Product commit `{source}` · [Chromium {tag}]({TAGS}{tag}) `{upstream}`

A dedicated builder [reported]({RUN}) a failure during **{outcome}**. This report contains no compiler log.
Use a clean checkout of the product commit on a suitable host with the
[build prerequisites]({URL}/blob/{source}/browser/README.md).
Run `python3 browser/tools/candidate.py --version {tag}{android}`.

Inspect the first failing operation on the builder. Preserve any local edits and repair the owning module.
Run the same command with `--report` after publishing the fix on dev. Only a successful archive
for this target and tag can automatically close this issue. Record progress in comments.
""")


def track(report):
    issues = open_issues()
    status = os.environ["STATUS"]
    if os.environ["CHECK"] != "success" or status not in ("current", "ready"):
        stage = report.get("stage", "checkout or discovery")
        remedy = "Check the release feeds and tag metadata. Retry transient errors before changing code."
        if stage == "pin validation":
            remedy = "Restore a single four-part Chromium version in `browser/chromium.pin`."
        elif stage == "ordered patch check":
            remedy = (
                f"Replay `python3 browser/tools/browser.py check --version {report['candidate']}`. "
                "Inspect the first failing patch and paths in the log. Repair the affected integration "
                "and patch with AI assistance, preserve patch order and rerun the check."
            )
    elif status == "ready" and os.environ["PROPOSE"] != "success":
        stage = "pull request creation"
        remedy = (
            f"Inspect `codex/browser-chromium-{report.get('candidate', '<version>')}`, dev drift, repository rules and "
            "the Actions setting allowing pull requests. Preserve any manual branch work."
        )
    else:
        if COMPONENTS in issues or missed_matrix():
            flag("retry")
        return publish(issues, MARKER)

    title = f"REZICS Browser update blocked during {stage}"
    body = f"""{details(report)}

**Blocked at {stage}.** {remedy}

Recheck discovery with `python3 browser/tools/updates/check.py`. After repairs land, run **Chromium Stable**
on `dev` again. See [recovery and verification]({URL}/blob/dev/browser/docs/updates.md).
Leave progress in comments. The next failed attempt replaces this description.
"""
    publish(issues, MARKER, title, body)


if __name__ == "__main__":
    if REPO != "rezics/rezics-next" or os.environ["GITHUB_REF"] != "refs/heads/dev":
        raise RuntimeError("Only the dev workflow may publish updates")
    action = {"propose": propose, "track": track, "components": components, "native": native}[sys.argv[1]]
    action(json.loads(os.environ["REPORT"] or "{}"))
