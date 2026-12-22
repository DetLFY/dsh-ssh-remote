import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeLocalComponent,
  encodeLocalComponent,
  isPosixAbsolutePath,
  pathInside,
  quoteSshConfigArgument,
  sshMultiplexingOptions,
  usesSshMultiplexing,
} from '../platform.js';

test('SSH multiplexing is used on POSIX Hosts only', () => {
  assert.equal(usesSshMultiplexing('win32'), false);
  assert.equal(usesSshMultiplexing('darwin'), true);
  assert.equal(usesSshMultiplexing('linux'), true);
});

test('multiplexing flags are omitted on Windows and present on POSIX', () => {
  assert.deepEqual(sshMultiplexingOptions('/tmp/dsh-ssh-501/%C', 'win32'), []);
  assert.deepEqual(sshMultiplexingOptions('/tmp/dsh-ssh-501/%C', 'darwin'), [
    '-o',
    'ControlMaster=auto',
    '-o',
    'ControlPath=/tmp/dsh-ssh-501/%C',
    '-o',
    'ControlPersist=300',
  ]);
});

test('Windows local path containment is case-insensitive', () => {
  assert.equal(
    pathInside(
      'C:\\Users\\Foo\\.dsh\\roots\\ubuntu',
      'c:\\users\\foo\\.dsh\\roots\\ubuntu\\home\\detlfy\\项目',
      'win32',
    ),
    true,
  );
  assert.equal(pathInside('C:\\Users\\Foo', 'D:\\Users\\Foo\\project', 'win32'), false);
  assert.equal(pathInside('C:\\Users\\Foo', 'C:\\Users\\Foobar', 'win32'), false);
  assert.equal(pathInside('C:\\', 'C:\\Users\\Foo', 'win32'), true);
  assert.equal(pathInside('C:\\', 'D:\\Users\\Foo', 'win32'), false);
});

test('POSIX local path containment remains case-sensitive', () => {
  assert.equal(pathInside('/Users/Foo/.dsh', '/Users/Foo/.dsh/roots/host/file', 'linux'), true);
  assert.equal(pathInside('/Users/Foo/.dsh', '/Users/foo/.dsh/roots/host/file', 'linux'), false);
  assert.equal(pathInside('/tmp/a', '/tmp/ab', 'linux'), false);
  assert.equal(pathInside('/', '/tmp/a', 'linux'), true);
});

test('POSIX absolute paths are distinguishable from Windows drive paths', () => {
  assert.equal(isPosixAbsolutePath('/home/detlfy/project'), true);
  assert.equal(isPosixAbsolutePath('C:\\home\\detlfy\\project'), false);
  assert.equal(isPosixAbsolutePath('\\\\server\\share'), false);
});

test('Windows anchor components encode restricted names reversibly', () => {
  const components = ['normal', '项目', 'a:b', 'a?b*c', 'a<b>c', 'a|b', 'CON', 'con.txt', 'foo.', 'foo ', '100%', 'a\\b'];
  const unsafe = /[<>:"/\\|?*\u0000-\u001f]/;
  for (const original of components) {
    const encoded = encodeLocalComponent(original, 'win32');
    assert.doesNotMatch(encoded, unsafe, `encoded component still contains a restricted character: ${encoded}`);
    assert.doesNotMatch(encoded, /[ .]$/, `encoded component has a trailing dot or space: ${encoded}`);
    assert.notEqual(encoded.toUpperCase(), 'CON', `reserved device name was not escaped: ${encoded}`);
    assert.equal(decodeLocalComponent(encoded, 'win32'), original, `round trip failed for ${original}`);
  }
  assert.equal(encodeLocalComponent('a:b', 'linux'), 'a:b');
  assert.equal(decodeLocalComponent('a:b', 'linux'), 'a:b');
});

test('OpenSSH config paths are quoted without altering backslashes', () => {
  assert.equal(
    quoteSshConfigArgument('C:\\Users\\Foo Bar\\.dsh\\ssh-remote\\known_hosts'),
    '"C:\\Users\\Foo Bar\\.dsh\\ssh-remote\\known_hosts"',
  );
  assert.equal(quoteSshConfigArgument('/tmp/a b/known_hosts'), '"/tmp/a b/known_hosts"');
});
