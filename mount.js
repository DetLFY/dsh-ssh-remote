/**
 * Remote workspace mounting.
 *
 * A mounted workspace is a real local directory used as a path anchor, but its
 * file operations and shell commands are executed on the SSH host. The mount
 * works by wrapping the composed `ctx.fs` provider and by redirecting the
 * `bash` tool for sessions whose working directory lies inside a mount.
 *
 * Local paths are always delegated to the original provider untouched.
 *
 * @module @local/dsh-ssh-remote/mount
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { decodeLocalComponent, encodeLocalComponent, isPosixAbsolutePath, isWindows, pathInside } from './platform.js';

const REMOTE_TARGET = Symbol('dsh.sshRemoteTarget');
const STORE_VERSION = 1;
const READ_LIMIT = 16 * 1024 * 1024;
const WATCH_INTERVAL_MS = 2000;

/**
 * Create the remote-workspace facility for one plugin activation.
 * @param deps - host services and operations shared with the SSH runtime.
 * @returns mount operations, lifecycle, and the current state view.
 */
export function createRemoteMounts(deps) {
  const { ctx, findHost, ensureReady, runSsh, execRemote, getConfig, getLocalRoots, isHostBlocked } = deps;
  const blocked = typeof isHostBlocked === 'function' ? isHostBlocked : () => false;
  const storePath = join(dshHome(), 'ssh-remote', 'workspaces.json');
  const baseRoot = join(dshHome(), 'ssh-remote', 'roots');
  const mounts = loadMounts(storePath);
  let installed;
  let started = false;
  function start() {
    if (started) return () => {};
    started = true;
    for (const mount of mounts.values()) ensureLocalRoot(mount);
    try {
      installed = installFileSystemPatch();
    } catch (error) {
      console.warn(`[ssh-remote] could not install the remote filesystem bridge: ${messageOf(error)}`);
      installed = undefined;
    }
    let offTool;
    try {
      offTool = typeof ctx.on === 'function' ? ctx.on('tools/execute', onToolExecute) : undefined;
    } catch (error) {
      console.warn(`[ssh-remote] could not install the remote shell bridge: ${messageOf(error)}`);
      offTool = undefined;
    }
    let registryInjection;
    let queryInjection;
    try {
      registryInjection = ctx.inject(['workspaceRegistry'], () => {
        void reconcile();
      });
    } catch (error) {
      console.warn(`[ssh-remote] could not observe the workspace registry: ${messageOf(error)}`);
      registryInjection = undefined;
    }
    try {
      queryInjection = ctx.inject(['workspaceRegistry', 'sessionQuery'], () => {
        for (const mount of mounts.values()) {
          if (mount.mounted !== false && mount.hidden !== true) void repairMountSessions(mount);
        }
      });
    } catch (error) {
      console.warn(`[ssh-remote] could not observe the session query service: ${messageOf(error)}`);
      queryInjection = undefined;
    }
    return () => {
      try {
        offTool?.();
      } catch {
        // the event graph is already gone
      }
      try {
        registryInjection?.dispose();
      } catch {
        // the injection is already gone
      }
      try {
        queryInjection?.dispose();
      } catch {
        // the injection is already gone
      }
      installed?.();
      installed = undefined;
      started = false;
    };
  }

  async function reconcile() {
    for (const mount of mounts.values()) {
      if (mount.mounted === false) {
        if (mount.hidden !== true) await hideMount(mount);
        else await ensureHidden(mount);
        continue;
      }
      if (mount.hidden === true) {
        // An explicit disconnect persisted across a restart: keep the workspace
        // hidden until the host is connected again.
        await ensureHidden(mount);
        continue;
      }
      await restoreMountTitle(mount);
    }
  }

  function state() {
    return { workspaces: mountedMounts().map(mountView) };
  }

  function list() {
    return mountedMounts().map(mountView);
  }

  function mountedMounts() {
    return [...mounts.values()].filter((mount) => mount.mounted !== false);
  }

  function readArchivedSessionIds() {
    // The workspace registry does not expose an is-archived query. The
    // authoritative set lives in the workspace domain's global state; read it
    // before hiding so sessions the user archived by hand are left alone.
    try {
      const storage = ctx.get('storageDomain');
      const domain = storage === undefined || storage === null ? undefined : storage.get?.('workspace');
      const global = domain === undefined || domain === null ? undefined : domain.global?.get?.();
      const ids = global?.archivedSessionIds;
      return Array.isArray(ids) ? new Set(ids) : undefined;
    } catch {
      return undefined;
    }
  }

  async function mountWorkspace(hostReference, remotePath, title) {
    const host = findHost(hostReference);
    if (host === undefined) throw new Error(`Unknown SSH host "${String(hostReference)}".`);
    if (typeof remotePath !== 'string' || remotePath.trim() === '') throw new Error('A remote directory is required.');
    const state = await ensureReady(host, undefined);
    const requested = remotePath.trim();
    const expanded = requested === '~'
      ? state.home
      : requested.startsWith('~/')
        ? posix.join(state.home, requested.slice(2))
        : requested;
    const remoteRoot = remoteNormalize(expanded);
    const kind = await remoteKind(host, remoteRoot);
    if (kind === 'file') throw new Error(`${remoteRoot} is a file; choose a directory to mount.`);
    if (kind === 'missing') throw new Error(`${remoteRoot} does not exist on ${host.name}.`);
    const id = `${host.id}:${remoteRoot}`;
    const localRoot = localRootFor(host.id, remoteRoot);
    mkdirSync(localRoot, { recursive: true, mode: 0o700 });
    if (ctx.get('workspaceRegistry') === undefined) {
      throw new Error('The workspace registry is unavailable in this composition.');
    }
    const existing = mounts.get(id);
    const baseTitle = existing?.title || title || `${host.name}: ${remoteRoot}`;
    const mount = existing ?? {
      id,
      hostId: host.id,
      remoteRoot,
      localRoot,
      title: baseTitle,
      workspaceId: '',
      mounted: true,
      hidden: true,
      sessionIds: [],
    };
    mount.localRoot = localRoot;
    if (typeof mount.title !== 'string' || mount.title === '') mount.title = baseTitle;
    mount.mounted = true;
    mounts.set(id, mount);
    const workspace = await showMount(mount);
    return { mount: mountView(mount), workspace: { id: workspace.id, title: mount.title, path: workspace.path } };
  }

  async function showMount(mount) {
    const registry = ctx.get('workspaceRegistry');
    if (registry === undefined || registry === null) {
      throw new Error('The workspace registry is unavailable in this composition.');
    }
    mkdirSync(mount.localRoot, { recursive: true, mode: 0o700 });
    const workspace = await registry.create(mount.localRoot, mount.title);
    mount.workspaceId = workspace.id;
    const stored = Array.isArray(mount.sessionIds) ? mount.sessionIds : [];
    // attachSession prepends, so attach in reverse to restore the recorded order.
    for (const sessionId of [...stored].reverse()) {
      if (workspace.sessionIds.includes(sessionId)) continue;
      try {
        await workspace.attachSession(sessionId);
      } catch {
        // The session may have been deleted; restoring the rest still matters.
      }
    }
    // Only sessions this plugin archived are restored. A session the user
    // archived by hand stays archived (and hidden) after the workspace returns.
    const byPlugin = Array.isArray(mount.archivedByPlugin)
      ? mount.archivedByPlugin
      : stored;
    for (const sessionId of byPlugin) {
      try {
        await registry.unarchiveSession(sessionId);
      } catch {
        // Already unarchived or gone.
      }
    }
    mount.sessionIds = [];
    mount.archivedByPlugin = [];
    mount.hidden = false;
    mounts.set(mount.id, mount);
    try {
      await workspace.setTitle(mount.title);
    } catch {
      // A deleted/replaced workspace is repaired by repairMountSessions below.
    }
    await repairMountSessions(mount);
    persistMounts();
    return workspace;
  }

  async function hideMount(mount) {
    if (mount.hidden === true) return { archived: 0, workspaceId: mount.workspaceId };
    const registry = ctx.get('workspaceRegistry');
    let sessionIds = Array.isArray(mount.sessionIds) ? mount.sessionIds : [];
    let archivedByPlugin = [];
    let archived = 0;
    const archivedBefore = readArchivedSessionIds();
    if (registry !== undefined && registry !== null) {
      const workspace = typeof registry.get === 'function' ? registry.get(mount.workspaceId) : undefined;
      if (workspace !== undefined && workspace !== null) {
        sessionIds = [...workspace.sessionIds];
        for (const sessionId of sessionIds) {
          if (archivedBefore !== undefined && archivedBefore.has(sessionId)) {
            // Archived by the user before this hide: keep it archived and do not
            // restore it when the workspace comes back.
            continue;
          }
          try {
            await registry.archiveSession(sessionId, { stopActivity: true });
            archivedByPlugin.push(sessionId);
            archived += 1;
          } catch (error) {
            console.warn(`[ssh-remote] could not archive session ${String(sessionId)}: ${messageOf(error)}`);
          }
        }
        try {
          await registry.delete(mount.workspaceId);
        } catch (error) {
          console.warn(`[ssh-remote] could not hide workspace ${String(mount.workspaceId)}: ${messageOf(error)}`);
        }
      } else if (mount.workspaceId !== '') {
        try {
          await registry.delete(mount.workspaceId);
        } catch {
          // Already gone.
        }
      }
    }
    mount.sessionIds = sessionIds;
    mount.archivedByPlugin = archivedByPlugin;
    mount.hidden = true;
    mounts.set(mount.id, mount);
    persistMounts();
    return { archived, workspaceId: mount.workspaceId };
  }

  async function ensureHidden(mount) {
    const registry = ctx.get('workspaceRegistry');
    if (registry === undefined || registry === null || typeof registry.get !== 'function' || typeof registry.delete !== 'function') return;
    const workspace = registry.get(mount.workspaceId);
    if (workspace === undefined || workspace === null) return;
    try {
      await registry.delete(mount.workspaceId);
    } catch (error) {
      console.warn(`[ssh-remote] could not hide workspace ${String(mount.workspaceId)}: ${messageOf(error)}`);
    }
  }

  async function restoreMountTitle(mount) {
    const registry = ctx.get('workspaceRegistry');
    if (registry === undefined || registry === null || typeof registry.get !== 'function') return;
    const workspace = registry.get(mount.workspaceId);
    if (workspace === undefined || workspace === null || typeof workspace.setTitle !== 'function') return;
    if (workspace.title === mount.title) return;
    try {
      await workspace.setTitle(mount.title);
    } catch (error) {
      console.warn(`[ssh-remote] could not restore the workspace title: ${messageOf(error)}`);
    }
  }

  async function unmountWorkspace(reference) {
    const mount = findMount(reference);
    if (mount === undefined) throw new Error(`Unknown remote workspace "${String(reference)}".`);
    if (mount.mounted === false && mount.hidden === true) {
      return { removed: mount.id, archived: 0, workspaceId: mount.workspaceId };
    }
    mount.mounted = false;
    const result = await hideMount(mount);
    persistMounts();
    return { removed: mount.id, archived: result.archived, workspaceId: mount.workspaceId };
  }

  async function repairMountSessions(mount) {
    const registry = ctx.get('workspaceRegistry');
    if (registry === undefined || registry === null || typeof registry.get !== 'function') return;
    const workspace = registry.get(mount.workspaceId);
    if (workspace === undefined || workspace === null) return;
    const query = ctx.get('sessionQuery');
    if (query === undefined || query === null || typeof query.filterSessions !== 'function') return;
    let sessions;
    try {
      sessions = await query.filterSessions([{ kind: 'cwd', values: [mount.localRoot] }]);
    } catch {
      return;
    }
    const attached = new Set(workspace.sessionIds);
    for (const session of Array.isArray(sessions) ? sessions : []) {
      const sessionId = session?.header?.id;
      if (sessionId === undefined || attached.has(sessionId)) continue;
      if (session.header.origin === 'subagent') continue;
      try {
        await workspace.attachSession(sessionId);
        attached.add(sessionId);
      } catch {
        // A session in another workspace or a stale record stays ungrouped.
      }
    }
  }

  // -------------------------------------------------------------------------
  // Mount records
  // -------------------------------------------------------------------------

  function findMount(reference) {
    if (typeof reference !== 'string' || reference.trim() === '') return undefined;
    const wanted = reference.trim();
    return (
      mounts.get(wanted) ??
      [...mounts.values()].find((mount) => mount.workspaceId === wanted || mount.remoteRoot === wanted)
    );
  }

  function mountView(mount) {
    const host = findHost(mount.hostId);
    return {
      id: mount.id,
      hostId: mount.hostId,
      hostName: host?.name ?? mount.hostId,
      remoteRoot: mount.remoteRoot,
      localRoot: mount.localRoot,
      title: mount.title,
      workspaceId: mount.workspaceId,
      mounted: mount.mounted !== false,
      hidden: mount.hidden === true,
      connected: mount.hidden !== true && mount.mounted !== false && !blocked(mount.hostId) && host !== undefined,
    };
  }

  async function setHostConnected(hostId, connected) {
    for (const mount of mounts.values()) {
      if (mount.hostId !== hostId || mount.mounted === false) continue;
      if (connected) {
        if (mount.hidden === true) await showMount(mount);
      } else if (mount.hidden !== true) {
        await hideMount(mount);
      }
    }
  }

  function persistMounts() {
    mkdirSync(dirname(storePath), { recursive: true, mode: 0o700 });
    const payload = `${JSON.stringify({ version: STORE_VERSION, workspaces: [...mounts.values()] }, null, 2)}\n`;
    const temporary = `${storePath}.${process.pid}.tmp`;
    writeFileSync(temporary, payload, { mode: 0o600 });
    renameSync(temporary, storePath);
  }

  function ensureLocalRoot(mount) {
    try {
      mkdirSync(mount.localRoot, { recursive: true, mode: 0o700 });
    } catch {
      // A read-only home or removed directory leaves the mount unusable but does
      // not prevent the plugin from activating.
    }
  }

  // -------------------------------------------------------------------------
  // Path mapping
  // -------------------------------------------------------------------------

  function hostRootFor(hostId) {
    return join(baseRoot, hostId);
  }

  function findMountForLocalPath(path) {
    if (typeof path !== 'string' || path === '' || !isAbsolute(path)) return undefined;
    const normalized = resolve(path);
    let best;
    for (const mount of mounts.values()) {
      if (!pathInside(mount.localRoot, normalized)) continue;
      if (best === undefined || mount.localRoot.length > best.localRoot.length) best = mount;
    }
    if (best !== undefined) return best;
    // A remote workspace can reach absolute paths outside its root (for example
    // /etc). Those paths live under the same per-host anchor, so they still
    // belong to the host's execution world.
    for (const mount of mounts.values()) {
      const root = hostRootFor(mount.hostId);
      if (pathInside(root, normalized)) return mount;
    }
    return undefined;
  }

  function mapLocalToRemote(mount, localPath) {
    const normalized = resolve(localPath);
    if (pathInside(mount.localRoot, normalized)) {
      const rel = relative(mount.localRoot, normalized)
        .split(sep)
        .filter(Boolean)
        .map((part) => decodeLocalComponent(part))
        .join('/');
      return rel === '' ? mount.remoteRoot : remoteNormalize(posix.join(mount.remoteRoot, rel));
    }
    const hostRoot = hostRootFor(mount.hostId);
    if (pathInside(hostRoot, normalized)) {
      const rel = relative(hostRoot, normalized)
        .split(sep)
        .filter(Boolean)
        .map((part) => decodeLocalComponent(part))
        .join('/');
      return remoteNormalize(`/${rel}`);
    }
    throw new Error(`"${localPath}" is outside the mounted remote workspace.`);
  }

  function localRootFor(hostId, remoteRoot) {
    return defaultLocalRoot(hostId, remoteRoot);
  }

  function localPathFor(mount, remotePath) {
    const parts = remoteNormalize(remotePath)
      .split('/')
      .filter(Boolean)
      .map((part) => encodeLocalComponent(part));
    const root = hostRootFor(mount.hostId);
    return parts.length === 0 ? root : join(root, ...parts);
  }

  function isKnownLocalPath(path) {
    const normalized = resolve(path);
    const home = dshHome();
    if (pathInside(home, normalized)) return true;
    const extraRoots = typeof getLocalRoots === 'function' ? getLocalRoots() : [];
    for (const root of Array.isArray(extraRoots) ? extraRoots : []) {
      if (typeof root !== 'string' || root === '') continue;
      if (pathInside(root, normalized)) return true;
    }
    const registry = ctx.get('workspaceRegistry');
    if (registry !== undefined && registry !== null && typeof registry.list === 'function') {
      try {
        for (const workspace of registry.list()) {
          if (typeof workspace?.path !== 'string') continue;
          if (pathInside(workspace.path, normalized)) return true;
        }
      } catch {
        // registry not ready
      }
    }
    return false;
  }

  function locate(path, cwd) {
    if (typeof path !== 'string' || path === '') return undefined;
    const cwdMount =
      typeof cwd === 'string' && cwd !== '' ? findMountForLocalPath(resolve(cwd)) : undefined;
    // On Windows path.isAbsolute('/home/user') is true and resolve() would map
    // it to the current drive. Inside a remote mount a leading-slash path is a
    // POSIX remote path, not a local drive path; local paths use a drive letter
    // or a UNC prefix.
    if (isWindows() && cwdMount !== undefined && isPosixAbsolutePath(path)) {
      return { mount: cwdMount, remotePath: remoteNormalize(path) };
    }
    const absolute = isAbsolute(path) ? resolve(path) : undefined;
    if (absolute !== undefined) {
      const mount = findMountForLocalPath(absolute);
      if (mount !== undefined) return { mount, remotePath: mapLocalToRemote(mount, absolute) };
      // A path that belongs to a local workspace or the DSH home stays local,
      // even while the Session's cwd is a remote mount. This is the escape
      // hatch that lets a Session switch back to a local workspace.
      if (isKnownLocalPath(absolute) && existsSync(absolute)) return undefined;
    }
    if (cwdMount === undefined) return undefined;
    if (isAbsolute(path)) return { mount: cwdMount, remotePath: remoteNormalize(path) };
    const remoteCwd = mapLocalToRemote(cwdMount, resolve(cwd));
    return { mount: cwdMount, remotePath: remoteNormalize(posix.join(remoteCwd, path)) };
  }

  // -------------------------------------------------------------------------
  // Remote filesystem primitives
  // -------------------------------------------------------------------------

  async function hostFor(mount, signal) {
    const host = findHost(mount.hostId);
    if (host === undefined) {
      throw new Error(`SSH host "${mount.hostId}" is no longer configured; unmount or re-add the host.`);
    }
    await ensureReady(host, signal);
    return host;
  }

  async function remoteKind(host, remotePath) {
    const expr = shellQuote(remotePath);
    const result = await runSsh(
      host,
      `if [ -d ${expr} ]; then echo directory; elif [ -e ${expr} ]; then echo file; else echo missing; fi`,
      { timeoutMs: getConfig().commandTimeoutMs },
    );
    if (result.code !== 0) throw sshFailure(host, result);
    return result.stdout.trim();
  }

  async function remoteInfo(mount, remotePath, follow, signal) {
    const host = await hostFor(mount, signal);
    const expr = shellQuote(remotePath);
    const linkCheck = follow ? '' : 'if [ -L "$p" ]; then echo "symlink"; exit 0; fi; ';
    const script = [
      `p=${expr}`,
      `${linkCheck}if [ -d "$p" ]; then t=directory; elif [ -f "$p" ]; then t=file; elif [ -e "$p" ]; then t=other; else echo absent; exit 0; fi`,
      `s=$(stat -c '%s %Y' "$p" 2>/dev/null) || s=$(stat -f '%z %m' "$p" 2>/dev/null) || s='0 0'`,
      `printf '%s\\t%s' "$t" "$s"`,
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code !== 0) throw sshFailure(host, result);
    const text = result.stdout.trim();
    if (text === 'absent') return undefined;
    const [type, size, mtime] = text.split('\t');
    const numericSize = Number.parseInt(size ?? '0', 10);
    const numericMtime = Number.parseInt(mtime ?? '0', 10);
    return {
      type: type === 'directory' ? 'directory' : type === 'symlink' ? 'symlink' : type === 'file' ? 'file' : 'other',
      size: Number.isFinite(numericSize) ? numericSize : 0,
      version: `ssh:${Number.isFinite(numericSize) ? numericSize : 0}:${Number.isFinite(numericMtime) ? numericMtime : 0}`,
    };
  }

  async function remoteReadBytes(mount, remotePath, maxBytes, signal) {
    const host = await hostFor(mount, signal);
    const expr = shellQuote(remotePath);
    const script = [
      `if [ ! -f ${expr} ]; then echo 'dsh-ssh-remote: not a regular file' >&2; exit 3; fi`,
      `size=$(wc -c < ${expr} 2>/dev/null || echo 0)`,
      `if [ "$size" -gt ${maxBytes} ]; then echo "dsh-ssh-remote: file is larger than ${maxBytes} bytes" >&2; exit 4; fi`,
      `head -c "$size" ${expr} | base64`,
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code === 4) throw fsError('File is too large to read through this workspace.', 'FS_TOO_LARGE');
    if (result.code !== 0) throw sshFailure(host, result);
    return Buffer.from(result.stdout.replace(/\s+/g, ''), 'base64');
  }

  async function remoteReadRange(mount, remotePath, range, signal) {
    const host = await hostFor(mount, signal);
    const offset = Math.max(0, Math.trunc(range.offset));
    const length = Math.max(0, Math.trunc(range.length));
    if (length === 0) return Buffer.alloc(0);
    const expr = shellQuote(remotePath);
    const script = `tail -c +${offset + 1} ${expr} 2>/dev/null | head -c ${length} | base64`;
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code !== 0) throw sshFailure(host, result);
    return Buffer.from(result.stdout.replace(/\s+/g, ''), 'base64');
  }

  async function remoteWrite(mount, remotePath, content, signal) {
    const host = await hostFor(mount, signal);
    const expr = shellQuote(remotePath);
    const result = await runSsh(host, `cat > ${expr} || exit 5`, {
      signal,
      timeoutMs: getConfig().commandTimeoutMs,
      input: content,
    });
    if (result.code !== 0) throw sshFailure(host, result);
  }

  async function remoteList(mount, remotePath, signal) {
    const host = await hostFor(mount, signal);
    const expr = shellQuote(remotePath);
    const script = [
      `cd ${expr} 2>/dev/null || { echo 'dsh-ssh-remote: directory not found' >&2; exit 2; }`,
      'find . -mindepth 1 -maxdepth 1 -print | LC_ALL=C sort | while IFS= read -r p; do',
      '  if [ -L "$p" ]; then t=l; elif [ -d "$p" ]; then t=d; else t=f; fi',
      '  s=$(stat -c \'%s %Y\' "$p" 2>/dev/null) || s=$(stat -f \'%z %m\' "$p" 2>/dev/null) || s=\'0 0\'',
      '  printf \'%s\\t%s\\t%s\\n\' "$t" "$s" "${p#./}"',
      'done',
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code !== 0) throw sshFailure(host, result);
    const entries = [];
    for (const line of result.stdout.split('\n')) {
      if (line === '') continue;
      const first = line.indexOf('\t');
      const second = first < 0 ? -1 : line.indexOf('\t', first + 1);
      if (first < 0 || second < 0) continue;
      const kind = line.slice(0, first);
      const [sizeText = '0', mtimeText = '0'] = line.slice(first + 1, second).split(' ');
      const name = line.slice(second + 1);
      if (name === '') continue;
      entries.push({
        name,
        type: kind === 'd' ? 'directory' : kind === 'f' ? 'file' : 'other',
        size: Number.parseInt(sizeText, 10) || 0,
        version: `ssh:${Number.parseInt(sizeText, 10) || 0}:${Number.parseInt(mtimeText, 10) || 0}`,
      });
    }
    return entries;
  }

  // -------------------------------------------------------------------------
  // ctx.fs patch
  // -------------------------------------------------------------------------

  function installFileSystemPatch() {
    const fs = ctx.get('fs');
    if (fs === undefined || fs === null) return () => {};
    const original = {};
    const methods = [
      'resolve',
      'processPath',
      'processPathFromHostPath',
      'fileUrl',
      'contains',
      'stat',
      'lstat',
      'readText',
      'streamText',
      'readBytes',
      'readByteRange',
      'listDir',
      'writeText',
      'editText',
      'watch',
    ];
    for (const method of methods) {
      if (typeof fs[method] === 'function') original[method] = fs[method];
    }
    const targetOf = (target) => (target !== null && typeof target === 'object' ? target[REMOTE_TARGET] : undefined);
    const mountOfTarget = (target) => {
      const info = targetOf(target);
      if (info === undefined) return undefined;
      const mount = mounts.get(info.mountId);
      if (mount === undefined) throw new Error('The mounted remote workspace no longer exists.');
      return { mount, remotePath: info.remotePath };
    };

    fs.resolve = async (path, opts = {}) => {
      const found = locate(path, opts?.cwd);
      if (found === undefined) return original.resolve.call(fs, path, opts);
      return makeTarget(found.mount, found.remotePath);
    };

    fs.processPath = (target) => {
      const remote = mountOfTarget(target);
      return remote === undefined ? original.processPath.call(fs, target) : target.displayPath;
    };

    fs.processPathFromHostPath = (hostPath) => {
      if (findMountForLocalPath(hostPath) !== undefined) return undefined;
      return original.processPathFromHostPath?.call(fs, hostPath);
    };

    fs.fileUrl = (target) => {
      const remote = mountOfTarget(target);
      return remote === undefined ? original.fileUrl.call(fs, target) : pathToFileURL(target.displayPath).href;
    };

    fs.contains = (parent, child) => {
      const left = mountOfTarget(parent);
      const right = mountOfTarget(child);
      if (left !== undefined && right !== undefined) {
        return left.mount.id === right.mount.id && remoteContains(left.remotePath, right.remotePath);
      }
      if (left !== undefined || right !== undefined) return false;
      return original.contains.call(fs, parent, child);
    };

    fs.stat = async (target, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.stat.call(fs, target, signal);
      const info = await remoteInfo(remote.mount, remote.remotePath, true, signal);
      return info === undefined ? undefined : { version: info.version, type: info.type === 'symlink' ? 'other' : info.type, size: info.size };
    };

    fs.lstat = async (path, opts = {}, signal) => {
      const found = locate(path, opts?.cwd);
      if (found === undefined) return original.lstat.call(fs, path, opts, signal);
      const info = await remoteInfo(found.mount, found.remotePath, false, signal);
      return info === undefined ? undefined : { version: info.version, type: info.type, size: info.size };
    };

    fs.readText = async (target, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.readText.call(fs, target, signal);
      return (await remoteReadBytes(remote.mount, remote.remotePath, READ_LIMIT, signal)).toString('utf8');
    };

    fs.streamText = async (target, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.streamText.call(fs, target, signal);
      const text = (await remoteReadBytes(remote.mount, remote.remotePath, READ_LIMIT, signal)).toString('utf8');
      return (async function* stream() {
        const chunk = 64 * 1024;
        for (let index = 0; index < text.length; index += chunk) yield text.slice(index, index + chunk);
      })();
    };

    fs.readBytes = async (target, signal, maxBytes) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.readBytes.call(fs, target, signal, maxBytes);
      return remoteReadBytes(remote.mount, remote.remotePath, maxBytes, signal);
    };

    fs.readByteRange = async (target, range, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.readByteRange.call(fs, target, range, signal);
      return remoteReadRange(remote.mount, remote.remotePath, range, signal);
    };

    fs.listDir = async (target, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.listDir.call(fs, target, signal);
      const entries = await remoteList(remote.mount, remote.remotePath, signal);
      return entries.map((entry) => ({
        name: entry.name,
        type: entry.type === 'directory' ? 'directory' : entry.type === 'file' ? 'file' : 'other',
        target: makeTarget(remote.mount, posix.join(remote.remotePath, entry.name)),
        version: entry.version,
        size: entry.size,
      }));
    };

    fs.writeText = async (target, content, expected, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.writeText.call(fs, target, content, expected, signal);
      const current = await remoteInfo(remote.mount, remote.remotePath, true, signal);
      if (expected?.kind === 'createIfAbsent' && current !== undefined) throw fsError('File already exists.', 'FS_EXISTS');
      if (expected?.kind === 'replaceIfVersion' && (current === undefined || current.version !== expected.version)) {
        throw fsError('File changed since it was read.', 'FS_STALE_VERSION');
      }
      const before = current === undefined ? null : (await remoteReadBytes(remote.mount, remote.remotePath, READ_LIMIT, signal)).toString('utf8');
      await remoteWrite(remote.mount, remote.remotePath, content, signal);
      const after = await remoteInfo(remote.mount, remote.remotePath, true, signal);
      return {
        operation: current === undefined ? 'create' : 'update',
        version: after?.version ?? `ssh:${content.length}:0`,
        before,
        after: content,
      };
    };

    fs.editText = async (target, edit, expected, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.editText.call(fs, target, edit, expected, signal);
      const current = await remoteInfo(remote.mount, remote.remotePath, true, signal);
      if (current === undefined) throw fsError('File not found.', 'FS_NOT_FOUND');
      if (expected !== undefined && expected.version !== current.version) throw fsError('File changed since it was read.', 'FS_STALE_VERSION');
      if (typeof edit?.oldString !== 'string' || edit.oldString === '') throw fsError('The text to replace must not be empty.', 'FS_EDIT_INVALID');
      const before = (await remoteReadBytes(remote.mount, remote.remotePath, READ_LIMIT, signal)).toString('utf8');
      const index = before.indexOf(edit.oldString);
      if (index < 0) throw fsError('The text to replace was not found in the file.', 'FS_EDIT_NOT_FOUND');
      const after = edit.replaceAll
        ? before.split(edit.oldString).join(edit.newString)
        : `${before.slice(0, index)}${edit.newString}${before.slice(index + edit.oldString.length)}`;
      await remoteWrite(remote.mount, remote.remotePath, after, signal);
      const next = await remoteInfo(remote.mount, remote.remotePath, true, signal);
      return { version: next?.version ?? current.version, before, after };
    };

    fs.watch = async (target, changed, signal) => {
      const remote = mountOfTarget(target);
      if (remote === undefined) return original.watch.call(fs, target, changed, signal);
      let closed = false;
      let signature;
      const readSignature = async () => {
        try {
          const info = await remoteInfo(remote.mount, remote.remotePath, true, signal);
          if (info === undefined) return 'absent';
          if (info.type !== 'directory') return info.version;
          const entries = await remoteList(remote.mount, remote.remotePath, signal);
          return entries.map((entry) => `${entry.name}:${entry.version}`).join('\n');
        } catch {
          return 'error';
        }
      };
      signature = await readSignature();
      const timer = setInterval(() => {
        if (closed) return;
        void readSignature().then((next) => {
          if (closed || next === signature) return;
          signature = next;
          try {
            changed();
          } catch {
            // the consumer owns its callback failures
          }
        });
      }, WATCH_INTERVAL_MS);
      timer.unref?.();
      const stop = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
      };
      signal?.addEventListener('abort', stop, { once: true });
      return async () => {
        signal?.removeEventListener('abort', stop);
        stop();
      };
    };

    return () => {
      for (const [method, implementation] of Object.entries(original)) {
        fs[method] = implementation;
      }
    };

    function makeTarget(mount, remotePath) {
      const displayPath = localPathFor(mount, remotePath);
      const target = {
        // The workspace registry and file tools treat targetKey as the canonical
        // stable identity, so it must remain the local anchor path. Remote
        // coordinates stay on the private symbol.
        targetKey: displayPath,
        displayPath,
      };
      Object.defineProperty(target, REMOTE_TARGET, {
        value: { mountId: mount.id, remotePath },
        enumerable: false,
      });
      return target;
    }
  }

  // -------------------------------------------------------------------------
  // bash redirection
  // -------------------------------------------------------------------------

  async function onToolExecute(exec, next) {
    if (exec.name !== 'bash' && exec.name !== 'grep' && exec.name !== 'glob') return next();
    if (exec.agent === undefined) return next();
    const workingDirectory = ctx.get('workingDirectory');
    if (workingDirectory === undefined || workingDirectory === null) return next();
    let cwd;
    try {
      cwd = await workingDirectory.ensure(exec.agent, exec.signal);
    } catch {
      return next();
    }
    const mount = findMountForLocalPath(cwd);
    if (mount === undefined) return next();
    const args = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {};
    const host = findHost(mount.hostId);
    if (host === undefined) return failure(`SSH host "${mount.hostId}" is no longer configured.`);
    let remoteCwd;
    try {
      remoteCwd = mapLocalToRemote(mount, resolve(cwd));
    } catch (error) {
      return failure(messageOf(error));
    }
    if (exec.name === 'grep') {
      try {
        return await remoteGrep(mount, host, remoteCwd, args, exec.signal);
      } catch (error) {
        return failure(messageOf(error));
      }
    }
    if (exec.name === 'glob') {
      try {
        return await remoteGlob(mount, host, remoteCwd, args, exec.signal);
      } catch (error) {
        return failure(messageOf(error));
      }
    }
    if (args.run_in_background === true) {
      return failure('Background commands are not supported in a mounted remote workspace yet. Run the command in the foreground, or use ssh_remote with action "exec".');
    }
    try {
      remoteCwd = remoteWorkdir(mount, cwd, args.workdir);
    } catch (error) {
      return failure(messageOf(error));
    }
    const timeoutMs = clamp(args.timeoutMs, 1000, 60 * 60 * 1000, getConfig().commandTimeoutMs);
    try {
      const result = await execRemote(host, typeof args.command === 'string' ? args.command : '', {
        cwd: remoteCwd,
        timeoutMs,
        signal: exec.signal,
      });
      const truncated = result.truncated === true;
      const value = {
        kind: 'foreground',
        cwd: remoteCwd,
        exitCode: result.exitCode,
        signal: null,
        timedOut: result.timedOut === true,
        aborted: result.aborted === true,
        timeoutMs,
        stdout: { text: result.stdout, truncated },
        stderr: { text: result.stderr, truncated },
      };
      return {
        isError: false,
        value,
        content: [{ type: 'text', text: renderRemoteResult(args.command, result) }],
      };
    } catch (error) {
      return failure(messageOf(error));
    }
  }

  function remoteSearchPath(mount, cwd, path) {
    if (typeof path !== 'string' || path.trim() === '') return '.';
    const value = path.trim();
    if (!isAbsolute(value)) return value;
    const localMount = findMountForLocalPath(resolve(value));
    if (localMount !== undefined) return mapLocalToRemote(localMount, resolve(value));
    return remoteNormalize(value);
  }

  function displayRemotePath(remoteCwd, remotePath) {
    const normalized = isAbsolute(remotePath)
      ? remoteNormalize(remotePath)
      : remoteNormalize(posix.join(remoteCwd, remotePath));
    if (normalized === remoteCwd) return '.';
    if (normalized.startsWith(`${remoteCwd}/`)) return normalized.slice(remoteCwd.length + 1);
    return normalized;
  }

  async function remoteGrep(mount, host, remoteCwd, args, signal) {
    await ensureReady(host, signal);
    const pattern = typeof args.pattern === 'string' ? args.pattern : '';
    if (pattern === '') throw new Error('pattern must be a non-empty string');
    const target = remoteSearchPath(mount, remoteCwd, args.path);
    const include = typeof args.include === 'string' && args.include !== '' ? ` --include=${shellQuote(args.include)}` : '';
    const script = [
      `cd ${shellQuote(remoteCwd)} 2>/dev/null || { echo 'dsh-ssh-remote: working directory not found' >&2; exit 2; }`,
      `LC_ALL=C grep -RIn --binary-files=without-match${include} -e ${shellQuote(pattern)} -- ${shellQuote(target)}`,
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code === 1) {
      return { isError: false, value: { matches: [] }, content: [{ type: 'text', text: 'No matches found' }] };
    }
    if (result.code !== 0) throw sshFailure(host, result);
    const matches = [];
    for (const line of result.stdout.split('\n')) {
      if (line === '') continue;
      const match = /^(.*?):(\d+):(.*)$/.exec(line);
      if (match === null) continue;
      matches.push({
        path: displayRemotePath(remoteCwd, match[1]),
        lineNumber: Number.parseInt(match[2], 10),
        line: match[3],
      });
      if (matches.length >= 2000) break;
    }
    return { isError: false, value: { matches }, content: [{ type: 'text', text: formatGrepValue(matches) }] };
  }

  async function remoteGlob(mount, host, remoteCwd, args, signal) {
    await ensureReady(host, signal);
    const pattern = typeof args.pattern === 'string' ? args.pattern : '';
    if (pattern.trim() === '') throw new Error('pattern must be a non-empty string');
    const target = remoteSearchPath(mount, remoteCwd, args.path);
    const searchRoot = target === '.' ? remoteCwd : isAbsolute(target) ? remoteNormalize(target) : remoteNormalize(posix.join(remoteCwd, target));
    const script = [
      `cd ${shellQuote(remoteCwd)} 2>/dev/null || { echo 'dsh-ssh-remote: working directory not found' >&2; exit 2; }`,
      `find ${shellQuote(target)} -type f -print | head -n 20000`,
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: getConfig().commandTimeoutMs });
    if (result.code !== 0) throw sshFailure(host, result);
    const matcher = globToRegExp(pattern);
    const paths = [];
    for (const line of result.stdout.split('\n')) {
      if (line === '') continue;
      const absolute = remoteNormalize(isAbsolute(line) ? line : posix.join(remoteCwd, line));
      const relativeToRoot = absolute === searchRoot
        ? ''
        : absolute.startsWith(`${searchRoot}/`)
          ? absolute.slice(searchRoot.length + 1)
          : absolute;
      const testPath = pattern.includes('/') ? relativeToRoot : posix.basename(absolute);
      if (!matcher.test(testPath)) continue;
      paths.push(displayRemotePath(remoteCwd, absolute));
      if (paths.length >= 2000) break;
    }
    paths.sort();
    const root = typeof args.path === 'string' && args.path.trim() !== '' ? args.path.trim() : '.';
    return {
      isError: false,
      value: { root, paths },
      content: [{ type: 'text', text: paths.length === 0 ? 'No files found' : paths.join('\n') }],
    };
  }

  function formatGrepValue(matches) {
    if (matches.length === 0) return 'No matches found';
    const byFile = new Map();
    for (const match of matches) {
      const group = byFile.get(match.path);
      if (group === undefined) byFile.set(match.path, [match]);
      else group.push(match);
    }
    const sections = [];
    for (const [path, group] of byFile) {
      sections.push(`${path}\n${group.map((match) => `Line ${match.lineNumber}: ${match.line}`).join('\n')}`);
    }
    return `Found ${matches.length} matches\n\n${sections.join('\n\n')}`;
  }

  function globToRegExp(pattern) {
    let source = '^';
    let index = 0;
    while (index < pattern.length) {
      const char = pattern[index];
      if (char === '*') {
        if (pattern[index + 1] === '*') {
          index += 2;
          if (pattern[index] === '/') {
            source += '(?:.*/)?';
            index += 1;
          } else {
            source += '.*';
          }
        } else {
          source += '[^/]*';
          index += 1;
        }
      } else if (char === '?') {
        source += '[^/]';
        index += 1;
      } else if (char === '{') {
        const close = pattern.indexOf('}', index);
        if (close < 0) {
          source += '\\{';
          index += 1;
        } else {
          const alternatives = pattern.slice(index + 1, close).split(',').map(escapeRegExp).join('|');
          source += `(?:${alternatives})`;
          index = close + 1;
        }
      } else {
        source += escapeRegExp(char);
        index += 1;
      }
    }
    return new RegExp(`${source}$`);
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function remoteWorkdir(mount, cwd, workdir) {
    if (typeof workdir === 'string' && workdir.trim() !== '') {
      const absolute = isAbsolute(workdir) ? resolve(workdir) : undefined;
      const localMount = absolute === undefined ? undefined : findMountForLocalPath(absolute);
      if (localMount !== undefined) return mapLocalToRemote(localMount, absolute);
      if (isAbsolute(workdir)) return remoteNormalize(workdir);
      return remoteNormalize(posix.join(mapLocalToRemote(mount, resolve(cwd)), workdir));
    }
    return mapLocalToRemote(mount, resolve(cwd));
  }

  function renderRemoteResult(command, result) {
    const chunks = [];
    if (typeof command === 'string' && command !== '') chunks.push(`$ ${command}`);
    if (result.stdout !== '') chunks.push(result.stdout.replace(/\n$/, ''));
    if (result.stderr !== '') chunks.push(`[stderr]\n${result.stderr.replace(/\n$/, '')}`);
    if (result.aborted === true) chunks.push('[aborted]');
    else if (result.timedOut === true) chunks.push('[timed out]');
    chunks.push(`[exit code: ${result.exitCode === null ? 'none' : result.exitCode}]`);
    return chunks.join('\n');
  }

  function failure(message) {
    return {
      isError: true,
      error: { message },
      content: [{ type: 'text', text: message }],
    };
  }

  return { start, state, list, mount: mountWorkspace, unmount: unmountWorkspace, setHostConnected };
}

// ---------------------------------------------------------------------------
// Store and path helpers
// ---------------------------------------------------------------------------

function dshHome() {
  const home = process.env.DSH_HOME;
  return typeof home === 'string' && home !== '' ? home : join(homedir(), '.dsh');
}

function defaultLocalRoot(hostId, remoteRoot) {
  const base = join(dshHome(), 'ssh-remote', 'roots', hostId);
  const parts = remoteNormalize(remoteRoot)
    .split('/')
    .filter(Boolean)
    .map((part) => encodeLocalComponent(part));
  return parts.length === 0 ? base : join(base, ...parts);
}

function loadMounts(storePath) {
  const mounts = new Map();
  let text;
  try {
    text = readFileSync(storePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn(`[ssh-remote] could not read ${storePath}: ${messageOf(error)}`);
    return mounts;
  }
  try {
    const data = JSON.parse(text);
    for (const entry of Array.isArray(data?.workspaces) ? data.workspaces : []) {
      if (
        entry === null ||
        typeof entry !== 'object' ||
        typeof entry.id !== 'string' ||
        typeof entry.hostId !== 'string' ||
        typeof entry.remoteRoot !== 'string' ||
        typeof entry.workspaceId !== 'string'
      ) {
        continue;
      }
      mounts.set(entry.id, {
        id: entry.id,
        hostId: entry.hostId,
        remoteRoot: entry.remoteRoot,
        localRoot: defaultLocalRoot(entry.hostId, entry.remoteRoot),
        title: typeof entry.title === 'string' ? entry.title : entry.remoteRoot,
        workspaceId: entry.workspaceId,
        mounted: entry.mounted !== false,
        hidden: entry.hidden === true,
        sessionIds: Array.isArray(entry.sessionIds)
          ? entry.sessionIds.filter((sessionId) => typeof sessionId === 'string')
          : [],
        archivedByPlugin: Array.isArray(entry.archivedByPlugin)
          ? entry.archivedByPlugin.filter((sessionId) => typeof sessionId === 'string')
          : Array.isArray(entry.sessionIds)
            ? entry.sessionIds.filter((sessionId) => typeof sessionId === 'string')
            : [],
      });
    }
  } catch (error) {
    console.warn(`[ssh-remote] could not parse ${storePath}: ${messageOf(error)}`);
  }
  return mounts;
}

function remoteNormalize(path) {
  const parts = [];
  for (const part of String(path).replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return `/${parts.join('/')}`;
}

function remoteContains(parent, child) {
  const base = parent.endsWith('/') ? parent : `${parent}/`;
  return child === parent || child.startsWith(base);
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function fsError(message, code) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function sshFailure(host, result) {
  const target = `${host.user === undefined ? '' : `${host.user}@`}${host.host}`;
  if (result.timedOut === true) return new Error(`Timed out reaching ${target}.`);
  const first = (result.stderr ?? '')
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line !== '');
  return new Error(`${target}: ${first ?? `ssh exited with status ${String(result.code)}`}`);
}

function messageOf(error) {
  if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message;
  return String(error);
}

function clamp(value, minimum, maximum, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(Math.max(Math.floor(number), minimum), maximum);
}
