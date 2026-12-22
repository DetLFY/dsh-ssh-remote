/**
 * Platform-specific path and OpenSSH helpers.
 *
 * Functions that depend on a platform accept it as an optional last argument so
 * the Windows rules can be unit-tested on a macOS or Linux Host.
 *
 * @module @local/dsh-ssh-remote/platform
 */

import { posix, win32 } from 'node:path';

const WINDOWS_UNSAFE = /[<>:"/\\|?*\u0000-\u001f]/g;
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;

/** @returns whether the Host is running on Windows. */
export function isWindows(platform = process.platform) {
  return platform === 'win32';
}

/**
 * Native Win32-OpenSSH does not implement client-side ControlMaster. On
 * Windows every SSH operation therefore opens its own connection.
 */
export function usesSshMultiplexing(platform = process.platform) {
  return platform !== 'win32';
}

/**
 * Multiplexing options for one ssh invocation. Returns an empty list on
 * Windows, where client-side ControlMaster is unavailable.
 */
export function sshMultiplexingOptions(controlPathValue, platform = process.platform) {
  if (!usesSshMultiplexing(platform)) return [];
  return ['-o', 'ControlMaster=auto', '-o', `ControlPath=${controlPathValue}`, '-o', 'ControlPersist=300'];
}

/**
 * A POSIX absolute path. On Windows this is distinct from a drive-qualified
 * path such as `C:\...`, which is a local path.
 */
export function isPosixAbsolutePath(value) {
  return typeof value === 'string' && value.startsWith('/');
}

/** Case-aware containment test for local filesystem paths. */
export function pathInside(root, candidate, platform = process.platform) {
  if (typeof root !== 'string' || typeof candidate !== 'string' || root === '' || candidate === '') return false;
  const path = platform === 'win32' ? win32 : posix;
  const rootResolved = path.resolve(root);
  const candidateResolved = path.resolve(candidate);
  const fold = platform === 'win32' ? (value) => value.toLowerCase() : (value) => value;
  const rootKey = fold(rootResolved);
  const candidateKey = fold(candidateResolved);
  const separator = platform === 'win32' ? '\\' : '/';
  const prefix = rootKey.endsWith(separator) ? rootKey : `${rootKey}${separator}`;
  return candidateKey === rootKey || candidateKey.startsWith(prefix);
}

function encodeByte(char) {
  return [...Buffer.from(char, 'utf8')]
    .map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, '0')}`)
    .join('');
}

/**
 * Encode one POSIX remote path component into a representable Windows filename
 * component. The encoding is reversible and a no-op on POSIX Hosts.
 */
export function encodeLocalComponent(component, platform = process.platform) {
  if (!isWindows(platform)) return component;
  const original = String(component);
  const reserved = WINDOWS_RESERVED.test(original);
  let name = original.replace(/%/g, '%25').replace(WINDOWS_UNSAFE, encodeByte);
  // Windows strips trailing dots and spaces from path components.
  name = name.replace(/[ .]+$/, (tail) => [...tail].map(encodeByte).join(''));
  if (reserved && name !== '') name = `${encodeByte(name[0])}${name.slice(1)}`;
  return name;
}

/** Reverse encodeLocalComponent. On POSIX Hosts the value is unchanged. */
export function decodeLocalComponent(component, platform = process.platform) {
  if (!isWindows(platform)) return component;
  return String(component).replace(/%([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

/**
 * Quote one path for an OpenSSH configuration value. Backslashes stay literal;
 * OpenSSH accepts quoted values in `-o` options.
 */
export function quoteSshConfigArgument(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}
