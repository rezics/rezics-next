#!/usr/bin/env bash
# Prepares a development host to run checks for scripts/remote-check.ts. Idempotent: it installs only what
# is missing and rewrites the slice and sshd drop-in only when their settings change. It validates sshd before reloading
# it, and preserves existing penalty exemptions unless a replacement CIDR list is supplied.
# The optional penaltyExemptCIDRs argument is a comma-separated list of IPv4 or IPv6 addresses with prefix lengths.
#
#   scripts/provision-check-host.sh <user@address> <ssh identity> <memoryMaxGiB> <cpuQuotaPercent> [penaltyExemptCIDRs]
#
# Loopback host setup:
#   mkdir -p .secrets/server/<name>
#   ssh-keygen -t ed25519 -f .secrets/server/<name>/operator-ed25519
#   sudo install -d -m 0700 /root/.ssh
#   { printf 'from="127.0.0.1,::1" '; cat .secrets/server/<name>/operator-ed25519.pub; } | sudo tee -a /root/.ssh/authorized_keys >/dev/null
#   scripts/provision-check-host.sh root@127.0.0.1 .secrets/server/<name>/operator-ed25519 <memoryMaxGiB> <cpuQuotaPercent>
set -euo pipefail

if [ "$#" -lt 4 ] || [ "$#" -gt 5 ]; then
  echo "usage: $0 <user@address> <identity> <memoryMaxGiB> <cpuQuotaPercent> [penaltyExemptCIDRs]" >&2
  exit 2
fi
address=$1
identity=$2
memory=$3
cpu=$4
penalty_exemptions=${5-}
[[ $address =~ ^[A-Za-z0-9._-]+@[A-Za-z0-9.:-]+$ ]] || { echo "bad address: $address" >&2; exit 2; }
[[ $memory =~ ^[1-9][0-9]*$ ]] || { echo "memoryMaxGiB must be a positive integer" >&2; exit 2; }
[[ $cpu =~ ^[1-9][0-9]*$ ]] || { echo "cpuQuotaPercent must be a positive integer" >&2; exit 2; }
[ -r "$identity" ] || { echo "identity is not readable: $identity" >&2; exit 2; }

valid_ipv4() {
  local octet
  local -a octets
  [[ $1 =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || return 1
  IFS=. read -r -a octets <<< "$1"
  for octet in "${octets[@]}"; do
    [[ $octet =~ ^(0|[1-9][0-9]{0,2})$ ]] && (( 10#$octet <= 255 )) || return 1
  done
}

valid_cidr() {
  local ip=${1%/*} prefix=${1##*/} groups group head maximum=32 compressed=0
  local -a parts
  [[ $1 == */* && $prefix =~ ^[0-9]{1,3}$ ]] || return 1
  if [[ $ip == *:* ]]; then
    maximum=128
    if [[ $ip == *.* ]]; then
      valid_ipv4 "${ip##*:}" || return 1
      ip=${ip%:*}:0:0
    fi
    if [[ $ip == *::* ]]; then
      groups=${ip#*::}
      [[ $groups != *::* ]] || return 1
      head=${ip%%::*}
      groups=$head${head:+${groups:+:}}$groups
      compressed=1
    else
      groups=$ip
    fi
    [[ $groups != :* && $groups != *: && $groups != *::* ]] || return 1
    IFS=: read -r -a parts <<< "$groups"
    for group in "${parts[@]}"; do [[ $group =~ ^[0-9a-fA-F]{1,4}$ ]] || return 1; done
    if (( compressed )); then (( ${#parts[@]} < 8 )) || return 1
    else (( ${#parts[@]} == 8 )) || return 1; fi
  else
    valid_ipv4 "$ip" || return 1
  fi
  (( 10#$prefix <= maximum ))
}

if [ "$#" -eq 5 ]; then
  remaining=$penalty_exemptions
  while :; do
    entry=${remaining%%,*}
    valid_cidr "$entry" || { echo "bad penalty exemption CIDR: $entry" >&2; exit 2; }
    [[ $remaining == *,* ]] || break
    remaining=${remaining#*,}
  done
fi

bun_version=1.5.0
bun_revision=9749a871ac9f4fec0bc51eea60116890314e5e37
# The kernel check runs npm-packaged tools (dbmate) whose launcher scripts start with `env node`, and tooling that
# needs node:sqlite; Debian's own Node is too old for it.
node_version=26.15.1
# The browser workspaces (apps/auth, apps/web, packages/ui) drive Chromium through Playwright; the version matches the
# one in their package.json files, and the browser and its system libraries are installed once per version.
playwright_version=1.66.1
loopback=0
case "${address#*@}" in
  127.0.0.1|::1|localhost) loopback=1 ;;
esac

printf -v remote_command '%q ' bash -s -- "$bun_version" "$node_version" "$memory" "$cpu" "$playwright_version" "$penalty_exemptions" "$loopback" "$bun_revision"
ssh -i "$identity" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 "$address" "$remote_command" <<'REMOTE'
set -euo pipefail
bun_version=$1
bun_revision=$8
node_version=$2
memory=$3
cpu=$4
playwright_version=$5
penalty_exemptions=${6-}
loopback=${7-0}

. /etc/os-release
host_os_id=${ID:-unknown}
host_os_like=${ID_LIKE:-}
case " $host_os_id $host_os_like " in
  *" fedora "*|*" rhel "*)
    package_manager=fedora
    sshd_service=sshd.service
    ;;
  *" debian "*)
    package_manager=debian
    sshd_service=ssh.service
    export DEBIAN_FRONTEND=noninteractive
    ;;
  *)
    echo "unsupported operating system ID '$host_os_id'" >&2
    exit 1
    ;;
esac

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

missing=()
if [ "$package_manager" = fedora ]; then
  for package in git rsync unzip xz curl ca-certificates util-linux bash; do
    rpm -q "$package" >/dev/null 2>&1 || missing+=("$package")
  done
  rpm -q python3 >/dev/null 2>&1 || missing+=(python3)
  if [ "${#missing[@]}" -gt 0 ]; then
    dnf install -y "${missing[@]}"
  fi
else
  for package in git rsync unzip xz-utils curl ca-certificates util-linux bash; do
    dpkg -s "$package" >/dev/null 2>&1 || missing+=("$package")
  done
  dpkg -s python3 >/dev/null 2>&1 || missing+=(python3)
  if [ "${#missing[@]}" -gt 0 ]; then
    apt-get update -qq
    apt-get install -y -qq --no-install-recommends "${missing[@]}" >/dev/null
  fi
fi

# Dependency preparation uses Linux subreaper custody and pidfds to stop only its owned installer tree.
python3 -c 'import ctypes, os, signal; assert hasattr(os, "pidfd_open") and hasattr(signal, "pidfd_send_signal"); assert ctypes.CDLL(None).prctl(36, 1, 0, 0, 0) == 0; fd = os.pidfd_open(os.getpid()); os.close(fd)'

# Compare the immutable build revision to identify the provisioned runtime.
if ! /usr/local/bin/bun --eval 'process.exit(Bun.revision === process.argv[1] ? 0 : 1)' "$bun_revision" 2>/dev/null; then
  case "$(uname -m)" in
    x86_64) build=x64; grep -q avx2 /proc/cpuinfo || build=x64-baseline ;;
    aarch64) build=aarch64 ;;
    *) echo "unsupported architecture $(uname -m)" >&2; exit 1 ;;
  esac
  curl -fsSL -o "$work/bun.tgz" "https://registry.npmjs.org/@oven/bun-linux-${build}/-/bun-linux-${build}-${bun_version}.tgz"
  tar -xzf "$work/bun.tgz" -C "$work"
  install -m 0755 "$work/package/bin/bun" /usr/local/bin/bun
fi

if [ "$(/usr/local/bin/node --version 2>/dev/null || true)" != "v$node_version" ]; then
  case "$(uname -m)" in
    x86_64) build=x64 ;;
    aarch64) build=arm64 ;;
    *) echo "unsupported architecture $(uname -m)" >&2; exit 1 ;;
  esac
  curl -fsSL -o "$work/node.tar.xz" "https://nodejs.org/dist/v${node_version}/node-v${node_version}-linux-${build}.tar.xz"
  mkdir -p /usr/local/lib/nodejs
  tar -xJf "$work/node.tar.xz" -C /usr/local/lib/nodejs
  ln -sfn "/usr/local/lib/nodejs/node-v${node_version}-linux-${build}/bin/node" /usr/local/bin/node
fi

legacy_transpiler_caches=(
  /root/.bun/install/cache/@t@
  /srv/rezics-check/bun-cache/@t@
)
for cache in "${legacy_transpiler_caches[@]}"; do
  rm -rf -- "$cache"
done
echo "removed legacy Bun runtime transpiler caches (if present): ${legacy_transpiler_caches[*]}"

mkdir -p /srv/rezics-check/slots /srv/rezics-check/runs /srv/rezics-check/bun-cache /srv/rezics-check/browsers /srv/rezics-check/datasets

# Walk admission is one host-wide FIFO. The sticky namespace admits each supported caller identity; its persistent
# mutex, sequence and slot locks stay at the same paths/inodes, while removable tickets live in a shared child so
# another identity can collect a dead owner's ticket.
walk_stack_directory=/tmp/rezics-walk-stacks
walk_stack_tickets=$walk_stack_directory/tickets
walk_stack_mutex=$walk_stack_directory/queue.lock
if [ -L "$walk_stack_directory" ]; then
  echo "provision: refusing symlinked walk stack directory: $walk_stack_directory" >&2
  exit 1
fi
mkdir -p "$walk_stack_directory"
chmod 1777 "$walk_stack_directory"
if [ -L "$walk_stack_tickets" ]; then
  echo "provision: refusing symlinked walk stack ticket directory: $walk_stack_tickets" >&2
  exit 1
fi
mkdir -p "$walk_stack_tickets"
chmod 0777 "$walk_stack_tickets"
if [ -L "$walk_stack_mutex" ]; then
  echo "provision: refusing symlinked walk stack mutex: $walk_stack_mutex" >&2
  exit 1
fi
touch "$walk_stack_mutex"
[ -f "$walk_stack_mutex" ] || { echo "provision: walk stack mutex is not a regular file: $walk_stack_mutex" >&2; exit 1; }
chmod 0666 "$walk_stack_mutex"
flock -x "$walk_stack_mutex" bash -s -- "$walk_stack_directory" "$walk_stack_tickets" <<'WALK_STACK'
set -euo pipefail
directory=$1
tickets=$2
for record in "$directory"/sequence "$directory"/sequence.next "$directory"/slot-*.lock "$directory"/wake; do
  [ ! -L "$record" ] || { echo "provision: refusing symlinked walk stack record: $record" >&2; exit 1; }
  [ -e "$record" ] || continue
  [ -f "$record" ] || { echo "provision: walk stack record is not a regular file: $record" >&2; exit 1; }
  chmod 0666 "$record"
done
for ticket in "$directory"/ticket-[0-9]*; do
  [ ! -L "$ticket" ] || { echo "provision: refusing symlinked walk stack ticket: $ticket" >&2; exit 1; }
  [ -e "$ticket" ] || continue
  [[ ${ticket##*/} =~ ^ticket-[0-9]+$ ]] || continue
  if ! flock -n -E 75 "$ticket" true; then
    echo "provision: legacy walk ticket is live; retry after its waiters drain: $ticket" >&2
    exit 1
  fi
done
for ticket in "$directory"/ticket-[0-9]*; do
  [ ! -L "$ticket" ] || { echo "provision: refusing symlinked walk stack ticket: $ticket" >&2; exit 1; }
  [ -e "$ticket" ] || continue
  [[ ${ticket##*/} =~ ^ticket-[0-9]+$ ]] || continue
  destination=$tickets/${ticket##*/}
  if [ -e "$destination" ]; then
    [ ! -L "$destination" ] || { echo "provision: refusing symlinked migrated walk stack ticket: $destination" >&2; exit 1; }
    [ "$ticket" -ef "$destination" ] || { echo "provision: walk stack ticket collision: $destination" >&2; exit 1; }
    rm -- "$ticket"
  else
    mv -- "$ticket" "$destination"
  fi
  chmod 0666 "$destination"
done
for ticket in "$tickets"/ticket-[0-9]*; do
  [ ! -L "$ticket" ] || { echo "provision: refusing symlinked walk stack ticket: $ticket" >&2; exit 1; }
  [ -e "$ticket" ] || continue
  [[ ${ticket##*/} =~ ^ticket-[0-9]+$ ]] || continue
  [ -f "$ticket" ] || { echo "provision: walk stack ticket is not a regular file: $ticket" >&2; exit 1; }
  chmod 0666 "$ticket"
done
WALK_STACK
echo "provision: walk stack directory mode $(stat -c '%a' "$walk_stack_directory"), tickets mode $(stat -c '%a' "$walk_stack_tickets"), shared records mode 666"

browsers=/srv/rezics-check/browsers
browser_marker="$browsers/.chromium-$playwright_version"
playwright() {
  PATH=/usr/local/bin:$PATH PLAYWRIGHT_BROWSERS_PATH=$browsers bun x "playwright@$playwright_version" "$@"
}

# The pinned CLI selects the revision directories. Its Linux payload names differ by architecture.
case "$(uname -m)" in
  x86_64) browser_platform=linux64 ;;
  aarch64) browser_platform=linux-arm64 ;;
  *) echo "provision: unsupported Chromium architecture $(uname -m)" >&2; exit 1 ;;
esac
browser_plan=$(playwright install --dry-run chromium)
browser_executable() {
  local prefix="$browsers/$1-" program=$2 first second directory match=
  while read -r first second directory; do
    [[ "$first $second" == "Install location:" && $directory == "$prefix"* ]] || continue
    [[ -z $match && ${directory#"$prefix"} =~ ^[0-9]+$ ]] || return 1
    match=$directory
  done <<< "$browser_plan"
  [[ -n $match ]] || return 1
  printf '%s/%s-%s/%s\n' "$match" "$program" "$browser_platform" "$program"
}
if ! chromium=$(browser_executable chromium chrome) ||
   ! headless=$(browser_executable chromium_headless_shell chrome-headless-shell); then
  echo "provision: cannot identify both Chromium locations from Playwright $playwright_version" >&2
  exit 1
fi

chromium_ready() {
  local executable status=0
  for executable in "$chromium" "$headless"; do
    if [[ ! -f $executable || ! -x $executable || -L $executable ]]; then
      echo "provision: missing or invalid Playwright executable: $executable" >&2
      echo "provision: affected revision directory: ${executable%/*/*}" >&2
      status=1
    fi
  done
  return "$status"
}

if [[ ! -f $browser_marker || -L $browser_marker ]] || ! chromium_ready 2>/dev/null; then
  rm -f -- "$browser_marker"
  if [ "$package_manager" = fedora ]; then
    playwright install --no-remove chromium
  else
    playwright install --with-deps --no-remove chromium
  fi
  if ! chromium_ready; then
    echo "provision: drain browser checks, move affected revision directories aside if present and provision again" >&2
    exit 1
  fi
  touch "$browser_marker"
fi

slice=/etc/systemd/system/rezics-check.slice
wanted=$(printf '[Unit]\nDescription=REZICS development checks\n\n[Slice]\nMemoryMax=%sG\nCPUQuota=%s%%\n' "$memory" "$cpu")
if [ "$(cat "$slice" 2>/dev/null || true)" != "$wanted" ]; then
  printf '%s\n' "$wanted" > "$slice"
  systemctl daemon-reload
fi
systemctl start rezics-check.slice

if [ "$loopback" -eq 1 ]; then
  echo "provision: loopback host, sshd left unchanged"
else
  sshd_config_dir=/etc/ssh/sshd_config.d
  sshd_dropin=$sshd_config_dir/90-rezics-checks.conf
  sshd_wanted=$(printf 'MaxStartups 100:30:300\nMaxSessions 64')
  if [ -n "$penalty_exemptions" ]; then
    sshd_exemptions="PerSourcePenaltyExemptList $penalty_exemptions"
  elif [ -e "$sshd_dropin" ]; then
    # Reading errors must abort provisioning rather than silently discard an exemption.
    sshd_exemptions=$(awk 'tolower($1) == "persourcepenaltyexemptlist" { print }' "$sshd_dropin")
  else
    sshd_exemptions=
  fi
  if [ -n "$sshd_exemptions" ]; then sshd_wanted=$(printf '%s\n%s' "$sshd_wanted" "$sshd_exemptions"); fi
  sshd_changed=0
  sshd_had_previous=0
  sshd_backup=$work/90-rezics-checks.conf
  if [ "$(cat "$sshd_dropin" 2>/dev/null || true)" != "$sshd_wanted" ]; then
    install -d -m 0755 "$sshd_config_dir"
    if [ -e "$sshd_dropin" ]; then
      cp -p "$sshd_dropin" "$sshd_backup"
      sshd_had_previous=1
    fi
    sshd_candidate=$(mktemp "$sshd_config_dir/.90-rezics-checks.XXXXXX")
    printf '%s\n' "$sshd_wanted" > "$sshd_candidate"
    chmod 0644 "$sshd_candidate"
    mv -f "$sshd_candidate" "$sshd_dropin"
    sshd_changed=1
  fi

  if sshd -t; then
    if [ "$sshd_changed" -eq 1 ]; then systemctl reload "$sshd_service"; fi
  else
    if [ "$sshd_changed" -eq 1 ]; then
      if [ "$sshd_had_previous" -eq 1 ]; then cp -p "$sshd_backup" "$sshd_dropin"; else rm -f "$sshd_dropin"; fi
    fi
    echo "sshd configuration validation failed; sshd was not reloaded" >&2
    exit 1
  fi
fi

echo "chromium for playwright $playwright_version, git $(git --version | cut -d" " -f3), rsync $(rsync --version | head -1 | cut -d" " -f4), node $(/usr/local/bin/node --version), bun $(/usr/local/bin/bun --version)"
systemctl show rezics-check.slice -p MemoryMax -p CPUQuotaPerSecUSec
REMOTE
