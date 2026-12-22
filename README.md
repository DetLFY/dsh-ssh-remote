# dsh-ssh-remote

A DeepSeek Harness (DSH) plugin bundle that exposes SSH-connected hosts as mounted
remote workspaces and as the `ssh_remote` agent tool.

The bundle is self-contained Host and Web-client code. It adds no npm dependencies
and has no build step.

## Status

- Version: 0.2.0.
- Verified against DSH 0.3.0-rc.4 (desktop profile, macOS).
- Windows Host support is experimental in 0.2.0 and was not exercised on Windows
  hardware during this release; see [Windows Hosts](#windows-hosts).
- The bundle integrates with internal DSH services (`ctx.fs`, `ctx.tools`,
  `ctx.on('tools/execute')`, `webServer`, `workspaceRegistry`, `sessionQuery`).
  These interfaces are not stable across DSH releases. Re-test after upgrading
  DSH.
- This repository is not affiliated with DeepSeek.

## Capabilities

- Persistent SSH host registry, maintained from the Web panel or supplied in the
  profile configuration.
- Connection lifecycle with per-host persisted intent:
  - a host whose last intent was **connected** reconnects on startup;
  - a host whose last intent was **disconnected** remains disconnected;
  - a host with no recorded intent connects lazily on first use.
- Remote directories mounted as virtual workspaces. File operations, `bash`,
  `grep`, and `glob` are redirected to the SSH host for Sessions whose working
  directory is inside the mount.
- Workspace unmount and host disconnect hide the workspace and archive only the
  Sessions that the plugin itself archived. Re-mounting restores those Sessions.
- The `ssh_remote` agent tool: `list_hosts`, `status`, `connect`, `disconnect`,
  `exec`, `ls`, `read`, `write`, `upload`, and `download`.
- Binary-safe file transfer in both directions (`upload` = local to remote,
  `download` = remote to local). Downloads are committed atomically through a
  temporary file.
- A Web panel for host management, connection state, directory browsing, file
  editing, and remote command execution.
- The plugin's OpenSSH known-host entries are written to a dedicated file under
  the DSH home directory; the user's `~/.ssh/known_hosts` is consulted read-only.

## Non-goals and limitations

- Password and keyboard-interactive authentication are not supported. The plugin
  runs with `BatchMode=yes`; only keys and ssh-agent identities can authenticate.
- Windows Host support is experimental and has not been verified on Windows
  hardware in this release. Native Win32-OpenSSH multiplexing is not supported;
  the Windows transport opens one SSH process per operation.
- Commands and tools inside a mounted workspace run on the remote host. They do
  not execute on the local machine and cannot read local files unless the file is
  transferred first.
- `bash` background jobs are rejected inside a mounted workspace.
- The terminal tool, Git/workspace snapshots, `@file` references, and "open in
  app" still use the local anchor directory, not the remote host.
- Remote `grep` and `glob` use POSIX `grep` and `find`; ripgrep-only options are
  not available.
- Remote directory watching polls every two seconds.
- Re-mounting recreates the Harness workspace registration. Its workspace ID and
  sidebar position can change; Session history and working directories are
  preserved.
- Git installation is supported. No npm package is published.
- Automated CI covers syntax, JSON validity, and platform helper unit tests only;
  integration tests require an SSH server and are not included.

## Architecture

The package contains four code modules:

| File | Role |
| --- | --- |
| `index.js` | Host Cordis plugin. Registers the `ssh_remote` tool and the panel HTTP route, owns SSH process execution, host state, connection intent, and file transfer. |
| `mount.js` | Mount registry and virtual-filesystem bridge. Wraps `ctx.fs`, intercepts `tools/execute` for `bash`/`grep`/`glob`, and manages workspace and Session visibility. |
| `client.js` | Browser module. Registers the **SSH Remote** sidebar item and panel; communicates with the Host through the same-origin JSON route. |
| `platform.js` | Platform helpers: Windows/POSIX path containment, anchor component encoding, OpenSSH path quoting, and the Windows multiplexing decision. |

`cordis.patch.yml` inserts the Host row and points at `@local/dsh-ssh-remote`.
The Web client is declared in `package.json` under `dsh.client`.

### Host data

State is stored under `$DSH_HOME/ssh-remote` (default `~/.dsh/ssh-remote`):

| Path | Contents |
| --- | --- |
| `hosts.json` | Hosts added from the panel. |
| `connections.json` | Last connection intent per host ID (`connected` or `disconnected`). |
| `workspaces.json` | Mount records, workspace IDs, Session IDs, and plugin-archived Session IDs. |
| `known_hosts` | OpenSSH known-host entries created by this plugin. |
| `roots/<host-id>/...` | Local anchor directories for mounted workspaces. |

No passwords or private keys are stored by the plugin. `identityFile` values are
paths; key material remains in the user's SSH configuration.

### Connection transport

The plugin spawns the `ssh` executable selected by `sshCommand` (default `ssh`).
Relevant options:

- `BatchMode=yes`, `StrictHostKeyChecking=accept-new`.
- On POSIX Hosts: `ControlMaster=auto`, `ControlPersist=300`, and
  `ControlPath=/tmp/dsh-ssh-<uid>/%C` (kept short for the OpenSSH `ControlPath`
  length limit).
- On Windows Hosts: `ControlMaster`, `ControlPath`, and `ControlPersist` are
  omitted. Native Win32-OpenSSH does not implement client-side ControlMaster;
  each operation opens a new SSH connection.
- `ForwardAgent=no`, `ForwardX11=no`, `ForwardX11Trusted=no`.

On POSIX Hosts, the control directory is validated before every operation: it
must be a real directory owned by the current user, with mode `0700`. The
operating system may purge `/tmp`; the directory is therefore recreated on each
operation. A `cannot bind to path` failure is retried once after recreation. The
failure occurs before the remote command executes, so the retry is safe. Windows
does not use a control directory.

A connection attempt is single-flight per host. Startup reconnection and lazy
connection attempts share the same in-flight operation.

### Connection intent

`connections.json` records intent, not an observed connection status:

- `connected`: the host should be connected. On startup the plugin calls `connect`;
  if the attempt fails, the observed state is `error` and the intent remains
  `connected` for a later retry.
- `disconnected`: implicit operations must not connect. On startup the host is
  blocked and mounted workspaces for that host are hidden.
- absent: no automatic connection. The panel or an agent operation may connect the
  host lazily.

When the intent file is first created, the plugin infers intent from existing
mounts: a visible mounted workspace implies `connected`; only hidden mounted
workspaces imply `disconnected`; no mounts leave the intent absent. Editing a host
does not change its intent. Removing a host deletes its intent entry.

## Requirements

- DSH 0.3.0-rc.4 (verified). Other DSH versions are untested.
- DSH on macOS, Linux, or Windows with the OpenSSH client (`ssh`; on Windows
  normally `ssh.exe`). The POSIX path is verified on macOS. Windows Host support
  is experimental in 0.2.0; see [Windows Hosts](#windows-hosts).
- Remote hosts with a POSIX shell and the following utilities: `sh`, `find`,
  `grep`, `stat`, `base64`, `head`, `tail`, `wc`, `cat`, `mkdir`.
- Non-interactive SSH authentication: an SSH key or an ssh-agent identity. The
  remote account must not require a password or interactive verification prompt.

### Windows Hosts

Version 0.2.0 adds a Windows Host code path. It is experimental: the path and
platform helpers are unit-tested on POSIX CI, but the end-to-end path was not
exercised on Windows hardware during this release.

- **Transport**: multiplexing is disabled on `win32`. The plugin omits
  `ControlMaster`, `ControlPath`, and `ControlPersist` and starts one `ssh`
  process per operation. `connect` and `disconnect` continue to govern whether
  new connections are permitted, but no persistent master socket exists. Expect
  higher per-operation latency than a multiplexed POSIX connection.
- **Control directory**: Windows does not use `/tmp/dsh-ssh-<uid>`, UID checks,
  or POSIX mode checks.
- **Paths**: local path containment is case-insensitive on Windows. Drive-letter
  and UNC paths are supported. While the Session cwd is a remote mount, a path
  beginning with `/` is a POSIX remote path, not a current-drive local path.
- **Anchor names**: remote path components containing characters Windows forbids
  (`< > : " / \ | ? *` or control characters), Windows device names, and
  trailing dots or spaces are percent-encoded in the local anchor. The mapping
  is reversible. `~\` and `~/` are both accepted for local home expansion.
- **Known-host path**: OpenSSH config paths are quoted, so user profiles with
  spaces are valid.
- **SSH executable and authentication**: `sshCommand` selects the executable.
  On Windows, when `sshCommand` is not set, the default is
  `%SystemRoot%\System32\OpenSSH\ssh.exe` if it exists and `ssh` otherwise. Native
  Windows OpenSSH and its ssh-agent service are the expected configuration; enable
  the Windows **OpenSSH Client** optional feature if `ssh.exe` is absent. The
  remote host must still provide a POSIX shell.

Remaining considerations: the default Windows `MAX_PATH` limit (260 characters)
can make deeply nested remote paths unusable as anchors; a future release may
use a hashed anchor layout. Windows ACLs, PowerShell, Windows OpenSSH versions,
and DSH on Windows were not tested here. Report failures with the Windows
version, `ssh -V`, DSH version, and the failing operation.

## Installation

The bundle is installed from the Git repository. No build step or dependency
installation is required.

### Plugin Manager

Use the DSH Plugin Manager installation target below, then enable the
`@local/dsh-ssh-remote` bundle if it is not enabled automatically:

```text
github:DetLFY/dsh-ssh-remote
```

For this release, use the tag:

```text
github:DetLFY/dsh-ssh-remote#v0.2.0
```

A full Git specification can be used to pin a revision:

```text
github:DetLFY/dsh-ssh-remote#<full-40-character-commit>
```

The DSH Plugin Manager also accepts a local package directory. Clone the
repository and install the checkout directory:

```bash
git clone https://github.com/DetLFY/dsh-ssh-remote.git
```

Then install the absolute path of the checkout with the Plugin Manager. The
installation uses the existing package metadata (`dsh.bundle.patch`); do not copy
the directory into `node_modules` manually.

### Updating

The Plugin Manager selects the source. For reproducible installations, pin a full
commit as shown above. A Git installation is not updated automatically when the
branch advances.

### Switching from a local-directory installation

A bundle installed from a local directory is recorded in the DSH profile as a link
dependency. Remove that bundle through Plugin Manager before installing a Git
specification for the same package name, and before deleting the local directory.
Deleting a linked directory while the profile still references it causes plugin
metadata failures such as `ENOENT ...\locale` and can prevent startup.

Recovery:

1. Restore the complete package at the original local path (for example, extract the
   matching release ZIP there).
2. Start DSH and uninstall the bundle from Plugin Manager.
3. Confirm that the profile no longer references the local path.
4. Install the Git target, then delete the old local directory.

Inspect the active profile with:

```powershell
$profile = "$env:USERPROFILE\.dsh\profiles\desktop"
Get-Content "$profile\package.json"
Get-Item "$profile\node_modules\@local\dsh-ssh-remote" |
  Format-List FullName, LinkType, Target
Get-ChildItem "$env:USERPROFILE\.dsh\profiles" -Directory
```

`dependencies["@local/dsh-ssh-remote"]` must no longer use a `link:` specification
after switching to the Git installation. Do not delete a local checkout that is still
linked from the profile.

### Verification

After installation and activation:

1. The sidebar contains **SSH Remote** (localized as **SSH 远程** in Chinese).
2. The `ssh_remote` tool is available to agents.
3. `POST /plugins/ssh-remote/api` with a `state` method returns the host list.

## Configuration

Configuration is read from the Host row created by `cordis.patch.yml`. Panel-added
hosts are merged with configured hosts. A configured host takes precedence and is
shown read-only in the panel.

```yaml
- id: ssh-remote
  name: '@local/dsh-ssh-remote'
  config:
    defaultHost: devbox          # optional host id or name
    connectTimeoutSec: 10
    commandTimeoutMs: 120000
    maxTransferBytes: 67108864
    transferTimeoutMs: 600000
    sshCommand: ssh
    localRoots:
      - ~
    hosts:
      - id: devbox
        name: Dev Box
        host: 10.0.0.5
        user: alice
        port: 22
        identityFile: ~/.ssh/id_ed25519
        proxyJump: bastion
        extraArgs: []
```

### Host fields

| Field | Required | Description |
| --- | --- | --- |
| `id` | No | Stable host identifier. Derived from name/address when omitted. |
| `name` | No | Display name. Defaults to `user@host`. |
| `host` | Yes | Host name or IP address. |
| `user` | No | SSH login name. |
| `port` | No | SSH port. Defaults to OpenSSH's configured port. |
| `identityFile` | No | Local private-key path; `~/` is expanded. |
| `proxyJump` | No | OpenSSH `-J` value. |
| `extraArgs` | No | Additional `ssh` arguments. Do not place secrets in this field. |

### Global options

| Option | Default | Description |
| --- | --- | --- |
| `defaultHost` | First host | Host id or name used when a tool call omits `host`. |
| `connectTimeoutSec` | `10` | SSH connect timeout, in seconds. |
| `commandTimeoutMs` | `120000` | Default timeout for `exec` and remote file operations. |
| `maxTransferBytes` | `67108864` (64 MiB) | Maximum size for one `upload` or `download`. Range: 1 KiB to 512 MiB. |
| `transferTimeoutMs` | `600000` (10 min) | Default timeout for one transfer. |
| `sshCommand` | `ssh` (Windows: `%SystemRoot%\System32\OpenSSH\ssh.exe` if present) | Executable used for SSH operations. `~/` and (on Windows) `~\` are expanded. |
| `localRoots` | `[<local home>]` | Local absolute path roots that remain local for file tools while a Session cwd is a remote mount. |

### `localRoots`

The bridge normally maps any absolute path to the remote host when the Session cwd
is a remote mount. The following paths remain local instead:

- `$DSH_HOME` (including the attachment store);
- registered local workspaces;
- existing paths under a configured `localRoots` entry.

The default `localRoots` is the local home directory. This permits `read` to open
chat attachments that the UI references by their original local path, such as
files in `~/Downloads`. It applies to `ctx.fs` file operations only. `bash`,
`grep`, and `glob` still run on the remote host.

`localRoots` is a lexical allowlist. If the local and remote home paths have the
same spelling (for example both `/home/alice`), a remote absolute path under that
prefix is treated as local. Use narrower roots in that case, or disable the
allowlist with `localRoots: []`.

## Remote workspace semantics

### Mounting

`workspace.mount` requires an existing remote directory. The plugin:

1. creates a local anchor directory under
   `$DSH_HOME/ssh-remote/roots/<host-id>/...`;
2. registers that anchor as a DSH workspace;
3. records the mount in `workspaces.json`.

The anchor is intentionally empty. It is a path identity, not a cache or mirror.

### File and tool routing

When a Session's working directory is inside a mount anchor:

| Operation | Execution side |
| --- | --- |
| `ctx.fs` file operations (`read`, `write`, `edit`, directory listing, watching) | Remote host, through the bridge. |
| `bash` | Remote host. |
| `grep` / `glob` | Remote host, using POSIX tools. |
| `upload` / `download` | Host process transfers bytes between the local and remote filesystems. |
| Local paths under `$DSH_HOME`, a registered local workspace, or `localRoots` | Local filesystem for `ctx.fs` file operations. |
| Terminal, snapshots, `@file`, "open in app" | Local anchor (not bridged). |

A relative read path resolves against the remote working directory. An absolute
path resolves to the remote host unless it matches one of the local exceptions
above.

### Moving back to a local workspace

Use the workspace picker, or `cd` to a path under a registered local workspace,
`$DSH_HOME`, or a configured `localRoots` entry.

### Unmount, disconnect, and Session restoration

- **Unmount** sets the mount's `mounted` flag to false, hides the workspace, and
  archives the Sessions that the plugin archives. The mount record remains so the
  workspace can be restored.
- **Disconnect** blocks implicit reconnection and hides mounted workspaces for the
  host. The `mounted` intent is retained.
- **Connect** restores hidden mounted workspaces for that host.
- Hiding deletes the workspace registration (the available DSH visibility
  mechanism) and archives only Sessions that were not already manually archived.
  The plugin records its own archived Session IDs in `archivedByPlugin`.
- Re-mounting creates a new workspace registration, reattaches all recorded
  Sessions, and unarchives only Sessions in `archivedByPlugin`. Sessions archived
  manually remain archived.
- The workspace ID and sidebar position can change because the workspace
  registration is recreated.

## Agent tool: `ssh_remote`

All actions return a structured result with `ok`, `action`, and a one-line
`summary`; failures return `{ ok: false, error }`. `host` is optional when exactly
one host is configured. `path` is a remote path. `localPath` is an absolute path
on the machine running the DSH Host; `~/` is expanded.

| Action | Parameters | Behavior |
| --- | --- | --- |
| `list_hosts` | none | List configured hosts and connection status. |
| `status` | `host` | Explicit connection-status query. |
| `connect` | `host` | Connect and clear an explicit disconnect block on success. |
| `disconnect` | `host` | Close the OpenSSH master, record `disconnected`, hide mounted workspaces. |
| `exec` | `command`, `cwd`, `timeoutMs` | Run a command in the remote login shell. |
| `ls` | `path` | List a remote directory. |
| `read` | `path`, `offset`, `limit` | Read a remote text file by line range. |
| `write` | `path`, `content`, `mkdirs` | Write complete UTF-8 content. Parent directories are created by default. |
| `upload` | `localPath`, `path`, `mkdirs`, `timeoutMs` | Copy one local file to a remote path. Binary-safe. |
| `download` | `path`, `localPath`, `mkdirs`, `timeoutMs` | Copy one remote file to a local path. Binary-safe. |

### Transfer behavior

- `upload` reads the local file into the Host process and writes its bytes to the
  remote file. The remote parent directory is created unless `mkdirs: false`.
- `download` first queries the remote file size, reads the remote bytes, and writes
  a temporary local file (`0600`) in the destination directory. It renames that
  file into place only after a successful read and write.
- `maxTransferBytes` is checked before the transfer. `download` also rejects a
  remote file whose reported size exceeds the limit.
- An interrupted `upload` can leave a partial remote file. `download` does not
  replace the destination until the transfer succeeds.
- Transfers buffer the file in memory; the limit applies to each direction.

## HTTP API

The bundled Web client calls one same-origin JSON route:

```text
POST /plugins/ssh-remote/api
Content-Type: application/json
{"method": "<name>", "args": {...}}
```

The handler rejects non-POST requests and cross-site browser requests. Responses
are `{ "ok": true, "value": ... }` or `{ "ok": false, "error": "..." }`.

Available methods include:

- `state`
- `host.save`, `host.remove`
- `connect`, `disconnect`
- `list`, `read`, `write`, `exec`, `upload`, `download`
- `workspace.mount`, `workspace.unmount`, `workspace.list`

This route is an implementation detail of the bundled panel. It is not a
versioned public API.

## Security model

- SSH authentication is non-interactive. The plugin never prompts for or stores a
  password. Do not depend on `extraArgs` to supply secrets.
- Remote commands, remote file access, and transfers execute under the remote
  SSH account's privileges. The remote account's shell is not sandboxed by DSH.
- The plugin runs in the DSH Host process. Its HTTP route and file bridge are not
  exposed as a public network service; access control is DSH's own Web access
  control and same-origin request handling.
- The fs bridge lets remote working directories access the local paths described
  in `localRoots`, plus `$DSH_HOME` and registered local workspaces. Review
  `localRoots` before using untrusted remote hosts or Sessions.
- `upload` and `download` access the local filesystem directly, outside the
  Session's workspace sandbox. An agent-driven `upload` can read any local file
  the Host user can read; `download` can write any absolute path the Host user can
  write. Apply DSH tool approvals and least-privilege Host accounts as appropriate.
- `extraArgs` is passed to the system `ssh` process. Treat it as trusted
  configuration.
- The plugin does not encrypt state files at rest. They contain paths, host IDs,
  and Session IDs, not credentials.

## Compatibility and maintenance

The plugin relies on DSH internals rather than a public plugin ABI. In particular:

- `ctx.fs` method wrapping for the virtual filesystem;
- `tools/execute` waterfall interception for `bash`, `grep`, and `glob`;
- `workspaceRegistry` and `sessionQuery` for workspace and Session visibility;
- `webServer.register` for the panel route.

An upgrade can break any of these integrations. Run the checks and a manual
connection/mount test before updating a profile used for important work.

CI runs `node --check` on the four JavaScript files, runs the platform helper
tests with `node --test test/platform.test.mjs`, and parses `package.json` and the locale
JSON files. It does not provision an SSH server.

## Development

No build or dependency installation is required.

```bash
node --check index.js
node --check mount.js
node --check client.js
node --check platform.js
node --test test/platform.test.mjs
```

Manual integration test outline:

1. Configure a disposable SSH host with key authentication.
2. Create and mount a temporary remote directory.
3. Verify `read`, `write`, `bash`, `grep`, `glob`, `upload`, and `download` from a
   Session whose cwd is the mount.
4. Verify disconnect, reconnect, and DSH restart behavior for the connection
   intent.
5. Unmount and verify that plugin-archived Sessions return on the next mount.

On Windows, additionally verify that an operation uses the native `ssh.exe`
without multiplexing and that paths containing spaces and drive letters map
correctly. Do not use a production host for destructive tests.

## License

[MIT](LICENSE)
