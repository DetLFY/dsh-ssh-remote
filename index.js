/**
 * SSH Remote — Host half.
 *
 * Connects to remote workspaces over the system OpenSSH client and exposes them
 * to two callers that share the same operations:
 *   - the agent, through the `ssh_remote` tool;
 *   - the Web panel, through one same-origin JSON route.
 *
 * Authentication is non-interactive by design (BatchMode): keys or ssh-agent
 * only, never a password prompt. Operations run in the Host process, not in the
 * workspace file sandbox, because they act on a different machine.
 *
 * @module @local/dsh-ssh-remote
 */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { chmod, lstat, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import { createRemoteMounts } from './mount.js';
import { isWindows, quoteSshConfigArgument, sshMultiplexingOptions, usesSshMultiplexing } from './platform.js';

/** Cordis plugin name. */
export const name = 'ssh-remote';

/** Services required by the agent tool. */
export const inject = ['tools', 'fs'];

const ROUTE_PATH = '/plugins/ssh-remote/api';
const OUTPUT_LIMIT = 2 * 1024 * 1024;
const READ_LIMIT = 1024 * 1024;
const BODY_LIMIT = 8 * 1024 * 1024;
const ACTIONS = ['list_hosts', 'status', 'connect', 'disconnect', 'exec', 'ls', 'read', 'write', 'upload', 'download'];

/**
 * Activate the plugin.
 * @param ctx - owning Cordis context.
 * @param rawConfig - the row config from cordis.patch.yml.
 */
export function apply(ctx, rawConfig) {
  const runtime = createRuntime(ctx, rawConfig);
  ctx.effect(() => runtime.start());
}

/**
 * Build one independent runtime instance (one per plugin activation).
 * @param ctx - owning Cordis context.
 * @param rawConfig - raw row config.
 * @returns the runtime surface.
 */
function createRuntime(ctx, rawConfig) {
  let config = normalizeConfig(rawConfig);
  const storePath = resolveStorePath();
  const stateDirectory = join(dshHome(), 'ssh-remote');
  mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
  const knownHostsPath = join(stateDirectory, 'known_hosts');
  try {
    // Keep plugin-known hosts out of the user's ~/.ssh/known_hosts. The file is
    // created once with owner-only permissions; OpenSSH appends new entries.
    writeFileSync(knownHostsPath, '', { flag: 'a', mode: 0o600 });
  } catch {
    // A read-only home degrades to the user's own known_hosts file.
  }
  /** Hosts added from the panel and persisted in the profile's ssh-remote folder. */
  const storedHosts = loadStoredHosts(storePath);
  /** Last-resort hosts when the profile store cannot be written. */
  const sessionHosts = new Map();
  /** In-memory connection state per host id; never persisted. */
  const states = new Map();
  /** Hosts the user explicitly disconnected; implicit operations must not reconnect them. */
  const blockedHosts = new Set();
  const connectionStorePath = join(stateDirectory, 'connections.json');
  /** Persisted last connection intent per host id: 'connected' or 'disconnected'. */
  const connectionStates = loadConnectionStates(connectionStorePath);
  /** In-flight connection attempts, shared by startup and lazy callers. */
  const pendingConnects = new Map();

  const tool = createTool();
  const remoteMounts = createRemoteMounts({
    ctx,
    findHost,
    ensureReady,
    runSsh,
    execRemote,
    getConfig: () => config,
    getLocalRoots: () => config.localRoots,
    isHostBlocked: (hostId) => blockedHosts.has(hostId),
  });

  return {
    start() {
      const disposers = [];
      disposers.push(ctx.tools.register(tool));
      // At boot the web server may not have published its service yet. Injecting
      // it registers the route when it appears and re-registers after a service
      // replacement, instead of silently skipping the route on a cold start.
      const routeInjection = ctx.inject(['webServer'], (webCtx) => {
        webCtx.effect(() => webCtx.webServer.register({ kind: 'exact', path: ROUTE_PATH, handler: handleApi }));
      });
      disposers.push(() => routeInjection.dispose());
      disposers.push(remoteMounts.start());
      void applyStartupConnections().catch((error) => {
        console.warn(`[ssh-remote] startup connection restore failed: ${describeError(error)}`);
      });
      return () => {
        for (const dispose of disposers.reverse()) {
          try {
            dispose();
          } catch (error) {
            console.warn(`[ssh-remote] cleanup failed: ${describeError(error)}`);
          }
        }
        for (const host of allHosts()) {
          void closeMaster(host).catch(() => {});
        }
        states.clear();
        blockedHosts.clear();
        sessionHosts.clear();
      };
    },
  };

  // -------------------------------------------------------------------------
  // Configuration and host lookup
  // -------------------------------------------------------------------------

  function allHosts() {
    const merged = [...config.hosts];
    const seen = new Set(merged.map((host) => host.id));
    for (const source of [storedHosts, sessionHosts]) {
      for (const host of source.values()) {
        if (!seen.has(host.id)) {
          merged.push(host);
          seen.add(host.id);
        }
      }
    }
    return merged;
  }

  function findHost(reference) {
    if (typeof reference !== 'string' || reference.trim() === '') return undefined;
    const wanted = reference.trim();
    const exact = allHosts().find((host) => host.id === wanted || host.name === wanted);
    if (exact !== undefined) return exact;
    const folded = wanted.toLowerCase();
    return allHosts().find(
      (host) => host.id.toLowerCase() === folded || host.name.toLowerCase() === folded || displayTarget(host).toLowerCase() === folded,
    );
  }

  function requireHost(reference) {
    const host = findHost(reference);
    if (host !== undefined) return host;
    if (reference === undefined || reference === null || reference === '') {
      const hosts = allHosts();
      if (hosts.length === 1) return hosts[0];
      const preferred = config.defaultHostId === undefined ? undefined : findHost(config.defaultHostId);
      if (preferred !== undefined) return preferred;
      if (hosts.length === 0) {
        throw new Error(
          'No SSH host is configured. Add one in the SSH Remote panel, or add a `hosts` list to the ssh-remote row in cordis.patch.yml.',
        );
      }
    }
    throw new Error(
      `Unknown SSH host "${String(reference)}". Call ssh_remote with action "list_hosts" to see the configured host ids.`,
    );
  }

  function hostView(host) {
    const state = states.get(host.id);
    return {
      id: host.id,
      name: host.name,
      user: host.user,
      host: host.host,
      port: host.port,
      identityFile: host.identityFile,
      remoteRoot: host.remoteRoot,
      target: displayTarget(host),
      status: state?.status ?? 'idle',
      detail: state?.status === 'connected' ? connectedDetail(state) : undefined,
      home: state?.home,
      error: state?.status === 'error' ? state.error : undefined,
      fromConfig: config.hosts.some((existing) => existing.id === host.id),
    };
  }

  function buildState() {
    return {
      hosts: allHosts().map(hostView),
      defaultHost: config.defaultHostId ?? null,
      persist: true,
      route: ROUTE_PATH,
      ...remoteMounts.state(),
    };
  }

  async function saveHost(input) {
    const host = normalizeHost(input);
    if (config.hosts.some((existing) => existing.id === host.id)) {
      throw new Error(
        `Host "${host.name}" is declared in cordis.patch.yml. Edit that row there, or add a host with a different id.`,
      );
    }
    storedHosts.set(host.id, host);
    sessionHosts.delete(host.id);
    let persisted = true;
    let warning;
    try {
      writeStoredHosts(storePath, storedHosts);
    } catch (error) {
      persisted = false;
      warning = `Could not write ${storePath}: ${describeError(error)}`;
      sessionHosts.set(host.id, host);
    }
    return { host: hostView(host), persisted, warning };
  }

  async function removeHost(id) {
    const wanted = String(id ?? '').trim();
    if (wanted === '') throw new Error('host id is required');
    const host = findHost(wanted);
    if (host === undefined) throw new Error(`Unknown SSH host "${wanted}"`);
    if (config.hosts.some((existing) => existing.id === host.id)) {
      throw new Error(`Host "${host.name}" is declared in cordis.patch.yml; remove that row there.`);
    }
    storedHosts.delete(host.id);
    sessionHosts.delete(host.id);
    states.delete(host.id);
    blockedHosts.delete(host.id);
    connectionStates.delete(host.id);
    try {
      persistConnectionStates();
    } catch (error) {
      console.warn(`[ssh-remote] could not persist connection state: ${describeError(error)}`);
    }
    let persisted = true;
    let warning;
    try {
      writeStoredHosts(storePath, storedHosts);
    } catch (error) {
      persisted = false;
      warning = `Could not write ${storePath}: ${describeError(error)}`;
    }
    if (config.defaultHostId === host.id) {
      config = { ...config, defaultHostId: allHosts()[0]?.id };
    }
    void closeMaster(host).catch(() => {});
    return { removed: host.id, persisted, warning };
  }

  // -------------------------------------------------------------------------
  // SSH plumbing
  // -------------------------------------------------------------------------

  function controlDirectoryPath() {
    const suffix = typeof process.getuid === 'function' ? String(process.getuid()) : 'user';
    // Keep the multiplexing path short: OpenSSH rejects ControlPath values over
    // 104 bytes, and macOS' per-user temp directory alone can exceed that. This
    // path is used only on Hosts where SSH multiplexing is enabled.
    return join('/tmp', `dsh-ssh-${suffix}`);
  }

  function controlPath() {
    return join(controlDirectoryPath(), '%C');
  }

  async function ensureControlDirectory() {
    if (!usesSshMultiplexing()) return undefined;
    const directory = controlDirectoryPath();
    // The OS may clean /tmp between operations (macOS purges it after idle
    // periods), so recreate the directory every time instead of caching it.
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const info = await lstat(directory);
    if (!info.isDirectory()) {
      throw new Error(`Refusing to use a non-directory SSH control path: ${directory}`);
    }
    if (typeof process.getuid === 'function' && info.uid !== process.getuid()) {
      throw new Error(`Refusing to use an SSH control directory owned by another user: ${directory}`);
    }
    if ((info.mode & 0o077) !== 0) await chmod(directory, 0o700);
    return directory;
  }

  function isControlPathFailure(stderr) {
    return usesSshMultiplexing() && typeof stderr === 'string' && stderr.includes('cannot bind to path');
  }

  function knownHostsOption() {
    const files = [knownHostsPath];
    const userKnownHosts = join(homedir(), '.ssh', 'known_hosts');
    if (existsSync(userKnownHosts)) files.push(userKnownHosts);
    // Quote each path so local user profiles containing spaces (common on
    // Windows) remain a single OpenSSH configuration value.
    return `UserKnownHostsFile=${files.map(quoteSshConfigArgument).join(' ')}`;
  }

  function sshFlags(host) {
    const flags = [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'ForwardAgent=no',
      '-o',
      'ForwardX11=no',
      '-o',
      'ForwardX11Trusted=no',
      '-o',
      `ConnectTimeout=${config.connectTimeoutSec}`,
      '-o',
      'StrictHostKeyChecking=accept-new',
      '-o',
      knownHostsOption(),
    ];
    if (usesSshMultiplexing()) flags.push(...sshMultiplexingOptions(controlPath()));
    if (host.port !== undefined) flags.push('-p', String(host.port));
    if (host.identityFile !== undefined) flags.push('-i', expandHome(host.identityFile));
    if (host.proxyJump !== undefined) flags.push('-J', host.proxyJump);
    for (const extra of host.extraArgs) flags.push(extra);
    return flags;
  }

  function destination(host) {
    return `${host.user === undefined ? '' : `${host.user}@`}${host.host}`;
  }

  function displayTarget(host) {
    return `${host.user === undefined ? '' : `${host.user}@`}${host.host}${host.port === undefined ? '' : `:${host.port}`}`;
  }

  async function runSsh(host, script, options = {}) {
    await ensureControlDirectory();
    const invoke = () => runProcess(config.sshCommand, [...sshFlags(host), destination(host), script], options);
    const first = await invoke();
    if (first.code !== 0 && isControlPathFailure(first.stderr)) {
      // The multiplexing socket directory vanished between mkdir and bind. The
      // command never ran, so one local retry is safe.
      await ensureControlDirectory();
      return invoke();
    }
    return first;
  }

  async function runSshBytes(host, script, options = {}) {
    await ensureControlDirectory();
    const invoke = () => runProcessBytes(config.sshCommand, [...sshFlags(host), destination(host), script], options);
    const first = await invoke();
    if (first.code !== 0 && isControlPathFailure(first.stderr)) {
      await ensureControlDirectory();
      return invoke();
    }
    return first;
  }

  async function closeMaster(host) {
    if (!usesSshMultiplexing()) return;
    try {
      await ensureControlDirectory();
      await runProcess(config.sshCommand, [...sshFlags(host), '-O', 'exit', destination(host)], { timeoutMs: 8000 });
    } finally {
      // A master that was already gone is not an error.
    }
  }

  function sshFailure(host, result) {
    const target = displayTarget(host);
    if (result.timedOut === true) {
      return new Error(`Timed out reaching ${target} after ${config.connectTimeoutSec}s.`);
    }
    if (result.aborted === true) return new Error(`Cancelled while contacting ${target}.`);
    if (isControlPathFailure(result.stderr)) {
      return new Error(
        `${target}: the SSH control socket directory was missing or removed; it has been recreated. Retry the operation.`,
      );
    }
    const stderr = (result.stderr ?? '').trim();
    const first = stderr
      .split('\n')
      .map((line) => line.trim())
      .find((line) => line !== '' && !line.startsWith('__DSH_SSH_SIZE__'));
    const detail = first ?? `ssh exited with status ${String(result.code)}`;
    const hint = stderr.includes('dsh-ssh-remote:')
      ? ''
      : '. Check the address and port, that the remote host is reachable, and that an SSH key or ssh-agent identity is available — BatchMode is on, so passwords are never prompted.';
    return new Error(`${target}: ${detail}${hint}`);
  }

  function connect(host, signal) {
    const pending = pendingConnects.get(host.id);
    if (pending !== undefined) return pending;
    const promise = connectNow(host, signal);
    pendingConnects.set(host.id, promise);
    return promise.finally(() => {
      if (pendingConnects.get(host.id) === promise) pendingConnects.delete(host.id);
    });
  }

  async function connectNow(host, signal) {
    const current = states.get(host.id);
    if (current?.status === 'connected' && current.home !== undefined) {
      blockedHosts.delete(host.id);
      rememberConnection(host.id, 'connected');
      void remoteMounts.setHostConnected(host.id, true);
      return current;
    }
    states.set(host.id, { status: 'connecting', since: Date.now() });
    try {
      await ensureControlDirectory();
      const result = await runSsh(
        host,
        'printf "%s\\n" "$(uname -s 2>/dev/null || echo unknown)" "$(hostname 2>/dev/null || echo unknown)" "$HOME"',
        { signal, timeoutMs: config.connectTimeoutSec * 1000 },
      );
      if (result.code !== 0 || result.timedOut === true) throw sshFailure(host, result);
      const [system = 'unknown', hostname = 'unknown', home = ''] = result.stdout.trim().split('\n');
      const next = {
        status: 'connected',
        since: Date.now(),
        system,
        hostname,
        home: home === '' ? '~' : home,
      };
      states.set(host.id, next);
      blockedHosts.delete(host.id);
      rememberConnection(host.id, 'connected');
      void remoteMounts.setHostConnected(host.id, true);
      return next;
    } catch (error) {
      states.set(host.id, { status: 'error', since: Date.now(), error: describeError(error) });
      throw error;
    }
  }

  async function applyStartupConnections() {
    for (const host of allHosts()) {
      let desired = connectionStates.get(host.id);
      if (desired === undefined) {
        // First run after the connection-intent feature: infer from whether this
        // host still has a visible mounted workspace.
        desired = inferConnectionState(host.id);
        if (desired !== undefined) rememberConnection(host.id, desired);
      }
      if (desired === 'disconnected') {
        blockedHosts.add(host.id);
        states.set(host.id, { status: 'disconnected', since: Date.now() });
        void remoteMounts.setHostConnected(host.id, false);
      } else if (desired === 'connected') {
        void connect(host).catch((error) => {
          console.warn(`[ssh-remote] startup reconnect to ${host.name} failed: ${describeError(error)}`);
        });
      }
    }
  }

  function inferConnectionState(hostId) {
    const hostMounts = remoteMounts.list().filter((mount) => mount.hostId === hostId);
    if (hostMounts.length === 0) return undefined;
    return hostMounts.some((mount) => mount.hidden !== true) ? 'connected' : 'disconnected';
  }

  function rememberConnection(hostId, state) {
    if (state !== 'connected' && state !== 'disconnected') return;
    if (connectionStates.get(hostId) === state) return;
    connectionStates.set(hostId, state);
    try {
      persistConnectionStates();
    } catch (error) {
      console.warn(`[ssh-remote] could not persist connection state: ${describeError(error)}`);
    }
  }

  function persistConnectionStates() {
    mkdirSync(stateDirectory, { recursive: true, mode: 0o700 });
    const payload = `${JSON.stringify({ version: 1, hosts: Object.fromEntries(connectionStates) }, null, 2)}\n`;
    const temporary = `${connectionStorePath}.${process.pid}.tmp`;
    writeFileSync(temporary, payload, { mode: 0o600 });
    renameSync(temporary, connectionStorePath);
  }

  async function ensureReady(host, signal) {
    if (blockedHosts.has(host.id)) {
      const error = new Error(
        `Host "${host.name}" is disconnected. Reconnect it in the SSH Remote panel or call ssh_remote with action "connect".`,
      );
      error.code = 'SSH_DISCONNECTED';
      throw error;
    }
    const current = states.get(host.id);
    if (current?.status === 'connected' && current.home !== undefined) return current;
    return connect(host, signal);
  }

  async function disconnect(host) {
    await closeMaster(host);
    blockedHosts.add(host.id);
    states.set(host.id, { status: 'disconnected', since: Date.now() });
    rememberConnection(host.id, 'disconnected');
    void remoteMounts.setHostConnected(host.id, false);
  }

  // -------------------------------------------------------------------------
  // Remote operations
  // -------------------------------------------------------------------------

  async function execRemote(host, command, options = {}) {
    if (typeof command !== 'string' || command.trim() === '') {
      throw new Error('"command" is required for action "exec".');
    }
    await ensureReady(host, options.signal);
    const script = options.cwd === undefined ? command : `cd ${remotePathExpr(options.cwd)} 2>/dev/null || { echo 'dsh-ssh-remote: cannot enter the working directory' >&2; exit 2; }; ${command}`;
    const result = await runSsh(host, script, {
      signal: options.signal,
      timeoutMs: timeoutOf(options.timeoutMs),
      input: options.input,
    });
    return {
      stdout: result.stdout,
      stderr: result.stderr,
      exitCode: result.code,
      timedOut: result.timedOut,
      truncated: result.truncated,
      aborted: result.aborted,
    };
  }

  async function listRemote(host, path, signal) {
    const expr = remotePathExpr(path);
    const script = [
      `cd ${expr} 2>/dev/null || { echo 'dsh-ssh-remote: directory not found or not accessible' >&2; exit 2; }`,
      'find . -mindepth 1 -maxdepth 1 -print | LC_ALL=C sort | while IFS= read -r p; do',
      '  if [ -L "$p" ]; then k=l; elif [ -d "$p" ]; then k=d; else k=f; fi',
      '  s=$(wc -c < "$p" 2>/dev/null | tr -d " " || echo 0)',
      '  printf \'%s\\t%s\\t%s\\n\' "$k" "$s" "${p#./}"',
      'done',
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: timeoutOf(undefined) });
    if (result.code !== 0) throw sshFailure(host, result);
    const entries = [];
    for (const line of result.stdout.split('\n')) {
      if (line === '') continue;
      const first = line.indexOf('\t');
      const second = first < 0 ? -1 : line.indexOf('\t', first + 1);
      if (first < 0 || second < 0) continue;
      const kind = line.slice(0, first);
      const size = Number.parseInt(line.slice(first + 1, second), 10);
      const entryName = line.slice(second + 1);
      if (entryName === '') continue;
      entries.push({
        name: entryName,
        type: kind === 'd' ? 'dir' : kind === 'l' ? 'link' : 'file',
        size: Number.isFinite(size) ? size : 0,
      });
    }
    entries.sort((left, right) => {
      if (left.type === 'dir' && right.type !== 'dir') return -1;
      if (left.type !== 'dir' && right.type === 'dir') return 1;
      return left.name.localeCompare(right.name);
    });
    return { entries, truncated: result.truncated };
  }

  async function readRemote(host, path, signal) {
    const expr = remotePathExpr(path);
    const script = [
      `if [ ! -f ${expr} ]; then echo 'dsh-ssh-remote: not a regular file' >&2; exit 3; fi`,
      `size=$(wc -c < ${expr} 2>/dev/null || echo 0)`,
      `take=$size; if [ "$take" -gt ${READ_LIMIT} ]; then take=${READ_LIMIT}; fi`,
      `head -c "$take" ${expr} | base64`,
      `printf '\\n__DSH_SSH_SIZE__%s\\n' "$size" >&2`,
    ].join('\n');
    const result = await runSsh(host, script, { signal, timeoutMs: timeoutOf(undefined) });
    if (result.code !== 0) throw sshFailure(host, result);
    const sizeMatch = /__DSH_SSH_SIZE__(\d+)/.exec(result.stderr);
    const size = sizeMatch === null ? undefined : Number.parseInt(sizeMatch[1], 10);
    const bytes = Buffer.from(result.stdout.replace(/\s+/g, ''), 'base64');
    return { bytes, size, truncated: size !== undefined && size > bytes.length };
  }

  async function writeRemote(host, path, content, options = {}) {
    const expr = remotePathExpr(path);
    const directory = remoteDirectory(path);
    const prefix = options.mkdirs === false ? '' : `mkdir -p ${remotePathExpr(directory)} || exit 4; `;
    const script = `${prefix}cat > ${expr} || exit 5; wc -c < ${expr}`;
    const result = await runSsh(host, script, {
      signal: options.signal,
      timeoutMs: timeoutOf(undefined),
      input: content,
    });
    if (result.code !== 0) throw sshFailure(host, result);
    const bytes = Number.parseInt(result.stdout.trim(), 10);
    return { bytes: Number.isFinite(bytes) ? bytes : Buffer.byteLength(content, 'utf8') };
  }

  async function uploadFile(host, localPath, remotePath, options = {}) {
    let info;
    try {
      info = await stat(localPath);
    } catch (error) {
      throw new Error(`Local file is not readable: ${localPath} (${describeError(error)})`);
    }
    if (!info.isFile()) throw new Error(`Local path is not a regular file: ${localPath}`);
    if (info.size > config.maxTransferBytes) {
      throw new Error(`Local file is larger than the transfer limit (${formatBytes(config.maxTransferBytes)}).`);
    }
    let data;
    try {
      data = await readFile(localPath);
    } catch (error) {
      throw new Error(`Could not read local file ${localPath}: ${describeError(error)}`);
    }
    const expr = remotePathExpr(remotePath);
    const directory = remotePathExpr(remoteDirectory(remotePath));
    const prefix = options.mkdirs === false ? '' : `mkdir -p ${directory} || exit 4; `;
    const result = await runSsh(host, `${prefix}cat > ${expr} || exit 5`, {
      input: data,
      signal: options.signal,
      timeoutMs: timeoutOf(options.timeoutMs ?? config.transferTimeoutMs),
    });
    if (result.code !== 0) throw sshFailure(host, result);
    return { bytes: data.length };
  }

  async function downloadFile(host, remotePath, localPath, options = {}) {
    const existing = await lstat(localPath).catch(() => undefined);
    if (existing?.isDirectory()) throw new Error(`Local destination is a directory: ${localPath}`);
    if (options.mkdirs !== false) await mkdir(dirname(localPath), { recursive: true, mode: 0o700 });
    const expr = remotePathExpr(remotePath);
    const sizeResult = await runSsh(
      host,
      `if [ ! -f ${expr} ]; then echo 'dsh-ssh-remote: not a regular file' >&2; exit 3; fi; wc -c < ${expr}`,
      { signal: options.signal, timeoutMs: timeoutOf(options.timeoutMs ?? config.transferTimeoutMs) },
    );
    if (sizeResult.code !== 0) throw sshFailure(host, sizeResult);
    const size = Number.parseInt(sizeResult.stdout.trim(), 10);
    if (!Number.isFinite(size)) throw new Error('Could not determine the remote file size.');
    if (size > config.maxTransferBytes) {
      throw new Error(`Remote file is larger than the transfer limit (${formatBytes(config.maxTransferBytes)}).`);
    }
    const result = await runSshBytes(host, `cat ${expr}`, {
      signal: options.signal,
      timeoutMs: timeoutOf(options.timeoutMs ?? config.transferTimeoutMs),
      maxBytes: config.maxTransferBytes,
    });
    if (result.code !== 0) throw sshFailure(host, result);
    const temporary = join(dirname(localPath), `.${basename(localPath)}.dsh-ssh-${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, result.bytes, { mode: 0o600 });
      await rename(temporary, localPath);
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw new Error(`Could not write local file ${localPath}: ${describeError(error)}`);
    }
    return { bytes: result.bytes.length };
  }

  // -------------------------------------------------------------------------
  // One operation layer for both callers
  // -------------------------------------------------------------------------

  async function runAction(action, args, signal) {
    switch (action) {
      case 'list_hosts':
      case 'status': {
        const hosts = allHosts().map(hostView);
        const summary =
          hosts.length === 0
            ? 'No SSH hosts are configured. Add one in the SSH Remote panel, or add a `hosts` list to the ssh-remote row in cordis.patch.yml.'
            : hosts
                .map(
                  (host) =>
                    `${host.name} (${host.target}) — ${host.status}${host.remoteRoot === undefined ? '' : ` · ${host.remoteRoot}`}`,
                )
                .join('\n');
        return {
          ok: true,
          action,
          summary,
          hosts: hosts.map((host) => {
            const item = {
              id: host.id,
              name: host.name,
              target: host.target,
              status: host.status,
            };
            if (host.remoteRoot !== undefined) item.remoteRoot = host.remoteRoot;
            return item;
          }),
        };
      }
      case 'connect': {
        const host = requireHost(args.host);
        const state = await connect(host, signal);
        return {
          ok: true,
          action,
          host: host.id,
          status: 'connected',
          detail: connectedDetail(state),
          summary: `Connected to ${host.name} (${connectedDetail(state)}). Home: ${state.home}.`,
        };
      }
      case 'disconnect': {
        const host = requireHost(args.host);
        await disconnect(host);
        return { ok: true, action, host: host.id, status: 'disconnected', summary: `Disconnected from ${host.name}; automatic reconnects are paused until connect.` };
      }
      case 'exec': {
        const host = requireHost(args.host);
        const result = await execRemote(host, args.command, {
          cwd: typeof args.cwd === 'string' && args.cwd.trim() !== '' ? args.cwd : undefined,
          timeoutMs: args.timeoutMs,
          signal,
        });
        const summary = result.aborted
          ? `Command cancelled on ${host.name}.`
          : result.timedOut
            ? `Command timed out on ${host.name}.`
            : `Exit code ${result.exitCode === null ? 'unknown' : result.exitCode} on ${host.name}.`;
        return {
          ok: result.exitCode === 0,
          action,
          host: host.id,
          exitCode: result.exitCode === null ? undefined : result.exitCode,
          stdout: result.stdout,
          stderr: result.stderr,
          timedOut: result.timedOut,
          truncated: result.truncated,
          summary,
        };
      }
      case 'ls': {
        const host = requireHost(args.host);
        const state = await ensureReady(host, signal);
        const path = typeof args.path === 'string' && args.path.trim() !== '' ? args.path.trim() : host.remoteRoot ?? state.home;
        const result = await listRemote(host, path, signal);
        return {
          ok: true,
          action,
          host: host.id,
          path,
          entries: result.entries,
          truncated: result.truncated,
          summary: `${result.entries.length} entries in ${path}.`,
        };
      }
      case 'read': {
        const host = requireHost(args.host);
        await ensureReady(host, signal);
        const path = requireRemotePath(args.path, 'read');
        const result = await readRemote(host, path, signal);
        const text = result.bytes.toString('utf8');
        const lines = text.split('\n');
        if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
        const offset = Math.max(1, toInteger(args.offset, 1));
        const limit = Math.min(Math.max(1, toInteger(args.limit, 2000)), 20000);
        const selected = lines.slice(offset - 1, offset - 1 + limit).join('\n');
        const lastLine = Math.min(lines.length, offset + limit - 1);
        return {
          ok: true,
          action,
          host: host.id,
          path,
          text: selected,
          totalLines: lines.length,
          truncated: result.truncated,
          summary: `Read ${lines.length} lines from ${path}${result.truncated ? ' (file truncated at 1 MiB)' : ''}; showing lines ${offset}-${lastLine}.`,
        };
      }
      case 'write': {
        const host = requireHost(args.host);
        await ensureReady(host, signal);
        const path = requireRemotePath(args.path, 'write');
        if (typeof args.content !== 'string') throw new Error('"content" is required for action "write".');
        const result = await writeRemote(host, path, args.content, { mkdirs: args.mkdirs !== false, signal });
        return {
          ok: true,
          action,
          host: host.id,
          path,
          bytes: result.bytes,
          summary: `Wrote ${result.bytes} bytes to ${path}.`,
        };
      }
      case 'upload': {
        const host = requireHost(args.host);
        await ensureReady(host, signal);
        const path = requireRemotePath(args.path, 'upload');
        const localPath = requireLocalPath(args.localPath, 'upload');
        const result = await uploadFile(host, localPath, path, {
          mkdirs: args.mkdirs !== false,
          signal,
          timeoutMs: args.timeoutMs,
        });
        return {
          ok: true,
          action,
          host: host.id,
          path,
          localPath,
          bytes: result.bytes,
          summary: `Uploaded ${formatBytes(result.bytes)} from ${localPath} to ${path}.`,
        };
      }
      case 'download': {
        const host = requireHost(args.host);
        await ensureReady(host, signal);
        const path = requireRemotePath(args.path, 'download');
        const localPath = requireLocalPath(args.localPath, 'download');
        const result = await downloadFile(host, path, localPath, {
          mkdirs: args.mkdirs !== false,
          signal,
          timeoutMs: args.timeoutMs,
        });
        return {
          ok: true,
          action,
          host: host.id,
          path,
          localPath,
          bytes: result.bytes,
          summary: `Downloaded ${formatBytes(result.bytes)} from ${path} to ${localPath}.`,
        };
      }
      default:
        throw new Error(`Unknown action "${String(action)}". Expected one of: ${ACTIONS.join(', ')}.`);
    }
  }

  // -------------------------------------------------------------------------
  // Agent tool
  // -------------------------------------------------------------------------

  function createTool() {
    return {
      name: 'ssh_remote',
      description:
        'Work inside a remote workspace over SSH: list configured hosts, connect or disconnect, run a shell command, list a remote directory, read or write a remote file, and upload or download files between this machine and the remote host. ' +
        'Authentication is non-interactive: the remote host must accept an SSH key or ssh-agent identity (passwords are never prompted). ' +
        'Start with action "list_hosts" to learn the host ids. The "path" parameter is a remote path on the selected host; "localPath" is an absolute path on the machine running the Harness Host.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ACTIONS,
            description:
              'Operation: list_hosts, status, connect, disconnect, exec, ls, read, write, upload, or download.',
          },
          host: {
            type: 'string',
            description: 'Host id or name from list_hosts. Optional when exactly one host is configured.',
          },
          command: {
            type: 'string',
            description: 'Shell command for action "exec"; it runs in the remote login shell.',
          },
          cwd: {
            type: 'string',
            description: 'Remote working directory for action "exec".',
          },
          path: {
            type: 'string',
            description:
              'Remote path for ls, read, and write; upload destination or download source for transfer actions. Defaults to the host root or home directory for ls.',
          },
          localPath: {
            type: 'string',
            description:
              'Absolute local path on the machine running the Harness Host: source for action "upload", destination for action "download". A leading "~/" is expanded.',
          },
          content: {
            type: 'string',
            description: 'Complete UTF-8 file content for action "write".',
          },
          offset: {
            type: 'integer',
            description: 'First line to return for action "read" (1-based).',
          },
          limit: {
            type: 'integer',
            description: 'Maximum number of lines to return for action "read" (default 2000).',
          },
          mkdirs: {
            type: 'boolean',
            description: 'Create missing parent directories for write, upload, and download (default true).',
          },
          timeoutMs: {
            type: 'integer',
            description: 'Timeout in milliseconds for exec or a file transfer (default: the host command/transfer limit).',
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          required: ['ok', 'action'],
          properties: {
            ok: { type: 'boolean', description: 'Whether the operation succeeded.' },
            action: { type: 'string', description: 'The requested action.' },
            summary: { type: 'string', description: 'One-line human-readable outcome.' },
            host: { type: 'string', description: 'Host id the operation used.' },
            status: { type: 'string', description: 'Connection status after the operation.' },
            detail: { type: 'string', description: 'Remote system and hostname when connected.' },
            error: { type: 'string', description: 'Connection error, when any.' },
            exitCode: { type: 'integer', description: 'Exit status of action "exec".' },
            stdout: { type: 'string', description: 'Standard output of action "exec".' },
            stderr: { type: 'string', description: 'Standard error of action "exec".' },
            timedOut: { type: 'boolean', description: 'Whether action "exec" hit its timeout.' },
            truncated: { type: 'boolean', description: 'Whether output was truncated.' },
            path: { type: 'string', description: 'Remote path used by ls, read, write, upload, or download.' },
            localPath: { type: 'string', description: 'Local path used by an upload or download.' },
            text: { type: 'string', description: 'Selected file text for action "read".' },
            totalLines: { type: 'integer', description: 'Total line count of a read file.' },
            bytes: { type: 'integer', description: 'Bytes written by action "write".' },
            entries: {
              type: 'array',
              description: 'Directory entries for action "ls".',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['name', 'type'],
                properties: {
                  name: { type: 'string' },
                  type: { type: 'string' },
                  size: { type: 'integer' },
                },
              },
            },
            hosts: {
              type: 'array',
              description: 'Configured hosts for actions list_hosts and status.',
              items: {
                type: 'object',
                additionalProperties: false,
                required: ['id', 'name', 'target', 'status'],
                properties: {
                  id: { type: 'string' },
                  name: { type: 'string' },
                  target: { type: 'string' },
                  status: { type: 'string' },
                  remoteRoot: { type: 'string' },
                },
              },
            },
          },
        },
        render(_args, value) {
          const chunks = [];
          if (typeof value.summary === 'string' && value.summary !== '') chunks.push(value.summary);
          if (Array.isArray(value.hosts) && value.hosts.length > 0) {
            chunks.push(value.hosts.map((host) => `• ${host.name} (${host.target}) — ${host.status}`).join('\n'));
          }
          if (Array.isArray(value.entries) && value.entries.length > 0) {
            chunks.push(
              value.entries
                .map((entry) =>
                  entry.type === 'dir'
                    ? `dir   ${entry.name}/`
                    : entry.type === 'link'
                      ? `link  ${entry.name}`
                      : `file  ${entry.name}  (${entry.size ?? 0} B)`,
                )
                .join('\n'),
            );
          }
          if (typeof value.text === 'string' && value.text !== '') chunks.push(value.text);
          if (typeof value.stdout === 'string' && value.stdout !== '') chunks.push(value.stdout);
          if (typeof value.stderr === 'string' && value.stderr !== '') chunks.push(`stderr:\n${value.stderr}`);
          return [{ type: 'text', text: chunks.length === 0 ? '(no output)' : chunks.join('\n\n') }];
        },
      },
      async execute(args, exec) {
        return runAction(args?.action, args ?? {}, exec.signal);
      },
    };
  }

  // -------------------------------------------------------------------------
  // Client route
  // -------------------------------------------------------------------------

  async function handleApi(request, response) {
    try {
      if (request.method !== 'POST') {
        sendJson(response, 405, { ok: false, error: 'Use POST for the SSH Remote API.' });
        return;
      }
      const site = request.headers['sec-fetch-site'];
      if (typeof site === 'string' && site !== 'same-origin' && site !== 'none') {
        sendJson(response, 403, { ok: false, error: 'Cross-origin requests are refused.' });
        return;
      }
      const body = await readJsonBody(request);
      const method = typeof body.method === 'string' ? body.method : '';
      const args = body.args !== null && typeof body.args === 'object' ? body.args : {};
      let value;
      switch (method) {
        case 'state':
          value = buildState();
          break;
        case 'host.save':
          value = await saveHost(args.host);
          break;
        case 'host.remove':
          value = await removeHost(args.id);
          break;
        case 'connect':
          value = await runAction('connect', { host: args.host }, undefined);
          break;
        case 'disconnect':
          value = await runAction('disconnect', { host: args.host }, undefined);
          break;
        case 'list':
          value = await runAction('ls', { host: args.host, path: args.path }, undefined);
          break;
        case 'read':
          value = await runAction(
            'read',
            { host: args.host, path: args.path, offset: 1, limit: 20000 },
            undefined,
          );
          break;
        case 'write':
          value = await runAction(
            'write',
            { host: args.host, path: args.path, content: args.content, mkdirs: args.mkdirs },
            undefined,
          );
          break;
        case 'exec':
          value = await runAction(
            'exec',
            { host: args.host, command: args.command, cwd: args.cwd, timeoutMs: args.timeoutMs },
            undefined,
          );
          break;
        case 'upload':
          value = await runAction(
            'upload',
            { host: args.host, path: args.path, localPath: args.localPath, mkdirs: args.mkdirs, timeoutMs: args.timeoutMs },
            undefined,
          );
          break;
        case 'download':
          value = await runAction(
            'download',
            { host: args.host, path: args.path, localPath: args.localPath, mkdirs: args.mkdirs, timeoutMs: args.timeoutMs },
            undefined,
          );
          break;
        case 'workspace.mount':
          value = await remoteMounts.mount(args.host, args.path, args.title);
          break;
        case 'workspace.unmount':
          value = await remoteMounts.unmount(args.id);
          break;
        case 'workspace.list':
          value = remoteMounts.list();
          break;
        default:
          throw new Error(`Unknown SSH Remote method "${method}".`);
      }
      sendJson(response, 200, { ok: true, value });
    } catch (error) {
      sendJson(response, 200, { ok: false, error: describeError(error) });
    }
  }
}

// ---------------------------------------------------------------------------
// UI-managed host store
// ---------------------------------------------------------------------------

function dshHome() {
  const home = process.env.DSH_HOME;
  return typeof home === 'string' && home !== '' ? home : join(homedir(), '.dsh');
}

function resolveStorePath() {
  // The Host process does not carry DSH_PROFILE_DIR, so keep one user-level
  // host store (shared by profiles) under the DSH home, honoring DSH_HOME.
  return join(dshHome(), 'ssh-remote', 'hosts.json');
}

function loadConnectionStates(storePath) {
  const states = new Map();
  let text;
  try {
    text = readFileSync(storePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn(`[ssh-remote] could not read ${storePath}: ${describeError(error)}`);
    return states;
  }
  try {
    const data = JSON.parse(text);
    const hosts = data !== null && typeof data === 'object' ? data.hosts : undefined;
    if (hosts !== null && typeof hosts === 'object') {
      for (const [hostId, value] of Object.entries(hosts)) {
        if (hostId !== '' && (value === 'connected' || value === 'disconnected')) states.set(hostId, value);
      }
    }
  } catch (error) {
    console.warn(`[ssh-remote] could not parse ${storePath}: ${describeError(error)}`);
  }
  return states;
}

function loadStoredHosts(storePath) {
  const hosts = new Map();
  let text;
  try {
    text = readFileSync(storePath, 'utf8');
  } catch (error) {
    if (error?.code !== 'ENOENT') console.warn(`[ssh-remote] could not read ${storePath}: ${describeError(error)}`);
    return hosts;
  }
  try {
    const data = JSON.parse(text);
    const list = Array.isArray(data?.hosts) ? data.hosts : [];
    for (const entry of list) {
      try {
        const host = normalizeHost(entry);
        hosts.set(host.id, host);
      } catch (error) {
        console.warn(`[ssh-remote] ignored stored host: ${describeError(error)}`);
      }
    }
  } catch (error) {
    console.warn(`[ssh-remote] could not parse ${storePath}: ${describeError(error)}`);
  }
  return hosts;
}

function writeStoredHosts(storePath, hosts) {
  mkdirSync(dirname(storePath), { recursive: true, mode: 0o700 });
  const payload = `${JSON.stringify({ version: 1, hosts: [...hosts.values()] }, null, 2)}\n`;
  const temporary = `${storePath}.${process.pid}.tmp`;
  writeFileSync(temporary, payload, { mode: 0o600 });
  renameSync(temporary, storePath);
}

// ---------------------------------------------------------------------------
// Configuration normalization
// ---------------------------------------------------------------------------

function normalizeConfig(raw) {
  const source = raw !== null && typeof raw === 'object' ? raw : {};
  const hosts = [];
  const seen = new Set();
  const input = Array.isArray(source.hosts) ? source.hosts : [];
  for (const entry of input) {
    try {
      const host = normalizeHost(entry);
      if (seen.has(host.id)) {
        console.warn(`[ssh-remote] duplicate host id "${host.id}" ignored`);
        continue;
      }
      seen.add(host.id);
      hosts.push(host);
    } catch (error) {
      console.warn(`[ssh-remote] ignored invalid host: ${describeError(error)}`);
    }
  }
  const defaultReference =
    typeof source.defaultHost === 'string' && source.defaultHost.trim() !== '' ? source.defaultHost.trim() : '';
  const defaultHost =
    defaultReference === ''
      ? hosts[0]
      : hosts.find((host) => host.id === defaultReference || host.name === defaultReference || makeId(defaultReference) === host.id);
  return {
    hosts,
    defaultHostId: defaultHost?.id ?? hosts[0]?.id,
    connectTimeoutSec: clampInteger(source.connectTimeoutSec, 1, 120, 10),
    commandTimeoutMs: clampInteger(source.commandTimeoutMs, 1000, 60 * 60 * 1000, 120000),
    maxTransferBytes: clampInteger(source.maxTransferBytes, 1024, 512 * 1024 * 1024, 64 * 1024 * 1024),
    transferTimeoutMs: clampInteger(source.transferTimeoutMs, 1000, 60 * 60 * 1000, 10 * 60 * 1000),
    localRoots: normalizeLocalRoots(source.localRoots),
    sshCommand: normalizeSshCommand(source.sshCommand),
  };
}

function defaultSshCommand() {
  if (isWindows()) {
    const systemRoot = process.env.SystemRoot ?? process.env.WINDIR ?? 'C:\\Windows';
    const systemSsh = join(systemRoot, 'System32', 'OpenSSH', 'ssh.exe');
    if (existsSync(systemSsh)) return systemSsh;
  }
  return 'ssh';
}

function normalizeSshCommand(value) {
  if (value === undefined || value === null || String(value).trim() === '') return defaultSshCommand();
  const command = expandHome(String(value).trim());
  if (/[\r\n]/.test(command)) {
    console.warn('[ssh-remote] ignored invalid sshCommand containing a newline; using the default SSH executable');
    return defaultSshCommand();
  }
  return command;
}

function normalizeLocalRoots(value) {
  const values = value === undefined ? [homedir()] : Array.isArray(value) ? value : [value];
  const roots = [];
  for (const entry of values) {
    if (typeof entry !== 'string') continue;
    const expanded = expandHome(entry.trim());
    if (!isAbsolute(expanded)) continue;
    roots.push(resolve(expanded));
  }
  return [...new Set(roots)];
}

function normalizeHost(raw) {
  if (raw === null || typeof raw !== 'object') throw new Error('host must be an object');
  const address = String(raw.host ?? '').trim();
  if (address === '') throw new Error('host address is required');
  if (/[\s\r\n]/.test(address) || address.startsWith('-')) throw new Error(`invalid host address "${address}"`);
  const port =
    raw.port === undefined || raw.port === null || raw.port === ''
      ? undefined
      : Number.parseInt(String(raw.port), 10);
  if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) {
    throw new Error(`invalid SSH port "${String(raw.port)}"`);
  }
  const user = raw.user === undefined || raw.user === null ? undefined : String(raw.user).trim();
  if (user !== undefined && user !== '' && !/^[A-Za-z0-9._-]+$/.test(user)) {
    throw new Error(`invalid SSH user "${user}"`);
  }
  const id = raw.id ? makeId(raw.id) : makeId(raw.name, user, address);
  return {
    id,
    name: String(raw.name ?? '').trim() || `${user === undefined || user === '' ? '' : `${user}@`}${address}`,
    host: address,
    user: user === '' ? undefined : user,
    port,
    identityFile: optionalText(raw.identityFile),
    remoteRoot: optionalText(raw.remoteRoot),
    proxyJump: optionalText(raw.proxyJump),
    extraArgs: Array.isArray(raw.extraArgs)
      ? raw.extraArgs.filter((value) => typeof value === 'string' && value !== '' && !/[\r\n]/.test(value))
      : [],
  };
}

function optionalText(value) {
  if (value === undefined || value === null) return undefined;
  const text = String(value).trim();
  return text === '' ? undefined : text;
}

function makeId(...candidates) {
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') continue;
    const id = candidate
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
    if (id !== '') return id;
  }
  const seed = candidates.map((value) => String(value ?? '')).join('|');
  return `host-${djb2(seed).toString(36)}`;
}

function djb2(value) {
  let hash = 5381;
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return hash;
}

// ---------------------------------------------------------------------------
// Small shared helpers
// ---------------------------------------------------------------------------

function connectedDetail(state) {
  const parts = [state?.system, state?.hostname].filter((part) => typeof part === 'string' && part !== '');
  return parts.length === 0 ? 'connected' : parts.join(' · ');
}

function describeError(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

function clampInteger(value, minimum, maximum, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(Math.max(Math.floor(number), minimum), maximum);
}

function toInteger(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.floor(number);
}

function timeoutOf(value) {
  if (value === undefined || value === null) return 120000;
  return clampInteger(value, 1000, 60 * 60 * 1000, 120000);
}

function expandHome(path) {
  if (path === '~') return homedir();
  if (path.startsWith('~/') || (isWindows() && path.startsWith('~\\'))) return join(homedir(), path.slice(2));
  return path;
}

function remoteDirectory(path) {
  const normalized = String(path);
  const index = normalized.lastIndexOf('/');
  if (index < 0) return '.';
  if (index === 0) return '/';
  return normalized.slice(0, index);
}

function remotePathExpr(path) {
  const text = String(path ?? '').trim();
  if (text === '' || text === '~') return '"$HOME"';
  if (text.startsWith('~/')) return `"$HOME"/${shellQuote(text.slice(2))}`;
  return shellQuote(text);
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

function requireRemotePath(value, action) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"path" is required for action "${action}".`);
  }
  return value.trim();
}

function requireLocalPath(value, action) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`"localPath" is required for action "${action}".`);
  }
  const expanded = expandHome(value.trim());
  if (!isAbsolute(expanded)) {
    throw new Error(`"localPath" must be an absolute path on the machine running the Harness Host for action "${action}".`);
  }
  return resolve(expanded);
}

function formatBytes(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return '0 B';
  if (number < 1024) return `${number} B`;
  if (number < 1024 * 1024) return `${(number / 1024).toFixed(1)} KiB`;
  return `${(number / (1024 * 1024)).toFixed(1)} MiB`;
}

// ---------------------------------------------------------------------------
// Process plumbing
// ---------------------------------------------------------------------------

/**
 * Run one child process with collected output, a timeout, and cancellation.
 * @param command - executable.
 * @param args - argv.
 * @param options - input, timeoutMs, signal, maxBytes.
 * @returns exit facts and collected text.
 */
function runProcess(command, args, options = {}) {
  const { input, timeoutMs = 120000, signal, maxBytes = OUTPUT_LIMIT } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelled before the SSH command started.'));
      return;
    }
    let child;
    try {
      child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      reject(error);
      return;
    }
    let stdout = '';
    let stderr = '';
    let stdoutBytes = 0;
    let stderrBytes = 0;
    let truncated = false;
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let killTimer;

    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      if (killTimer !== undefined) clearTimeout(killTimer);
      signal?.removeEventListener('abort', onAbort);
      settle(value);
    };
    const terminate = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // already gone
      }
      killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // already gone
        }
      }, 1500);
      killTimer.unref?.();
    };
    const onAbort = () => {
      aborted = true;
      terminate();
    };
    const timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs) : undefined;
    timer?.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });

    const collect = (chunk, stream) => {
      const current = stream === 'stdout' ? stdoutBytes : stderrBytes;
      if (current >= maxBytes) {
        truncated = true;
        return '';
      }
      const remaining = maxBytes - current;
      const part = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk;
      if (part.length < chunk.length) truncated = true;
      if (stream === 'stdout') {
        stdout += part.toString('utf8');
        stdoutBytes += part.length;
      } else {
        stderr += part.toString('utf8');
        stderrBytes += part.length;
      }
      return part;
    };

    child.stdout?.on('data', (chunk) => collect(chunk, 'stdout'));
    child.stderr?.on('data', (chunk) => collect(chunk, 'stderr'));
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, exitSignal) =>
      finish(resolve, {
        code: code === null ? null : code,
        signal: exitSignal ?? null,
        stdout,
        stderr,
        truncated,
        timedOut,
        aborted,
      }),
    );

    if (child.stdin !== undefined && child.stdin !== null) {
      child.stdin.on?.('error', () => {});
      if (input === undefined) child.stdin.end();
      else child.stdin.end(input);
    }
  });
}

/**
 * Run one child process and collect stdout as bytes (binary-safe).
 * @param command - executable.
 * @param args - argv.
 * @param options - timeoutMs, signal, maxBytes.
 * @returns exit facts plus the collected stdout Buffer.
 */
function runProcessBytes(command, args, options = {}) {
  const { timeoutMs = 120000, signal, maxBytes = 64 * 1024 * 1024 } = options;
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error('Cancelled before the transfer started.'));
      return;
    }
    let child;
    try {
      child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    } catch (error) {
      reject(error);
      return;
    }
    const chunks = [];
    let bytes = 0;
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let aborted = false;
    let tooLarge = false;
    let timer;
    let killTimer;

    const cleanup = () => {
      if (timer !== undefined) clearTimeout(timer);
      if (killTimer !== undefined) clearTimeout(killTimer);
      signal?.removeEventListener('abort', onAbort);
    };
    const finish = (settle, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      settle(value);
    };
    const terminate = () => {
      try {
        child.kill('SIGTERM');
      } catch {
        // already gone
      }
      killTimer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // already gone
        }
      }, 1500);
      killTimer.unref?.();
    };
    const onAbort = () => {
      aborted = true;
      terminate();
    };

    timer = timeoutMs > 0 ? setTimeout(() => {
      timedOut = true;
      terminate();
    }, timeoutMs) : undefined;
    timer?.unref?.();
    signal?.addEventListener('abort', onAbort, { once: true });

    child.stdout?.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) {
        tooLarge = true;
        terminate();
        return;
      }
      chunks.push(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 65536) stderr += chunk.toString('utf8');
    });
    child.on('error', (error) => finish(reject, error));
    child.on('close', (code, exitSignal) => {
      if (tooLarge) {
        finish(reject, new Error(`Transfer exceeds the ${maxBytes}-byte limit.`));
        return;
      }
      finish(resolve, {
        code: code === null ? null : code,
        signal: exitSignal ?? null,
        bytes: Buffer.concat(chunks),
        stderr,
        timedOut,
        aborted,
      });
    });
  });
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  response.end(body);
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on('data', (chunk) => {
      size += chunk.length;
      if (size > BODY_LIMIT) {
        reject(new Error('Request body is too large.'));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text === '' ? {} : JSON.parse(text));
      } catch {
        reject(new Error('Request body is not valid JSON.'));
      }
    });
    request.on('error', reject);
  });
}
