// Cross-build from reviewed, explicitly listed files. No runtime downloads.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const out = join(root, 'dist');
mkdirSync(out, { recursive: true });
const runtime = [
  'package.json',
  'LICENSE',
  'server.mjs',
  'windows.mjs',
  'actions.mjs',
  'access.mjs',
  'native-bar.mjs',
  'providers.mjs',
  'ui/index.html',
  'ui/mark.svg',
  'ui/style.css',
  'ui/app.js',
  'ui/apps.js',
  'ui/steps.js',
  'ui/live-screen.js',
  'ui/mic.js',
  'ui/orb.js',
  'ui/voice.js',
];
const buffers = runtime.map((file) => readFileSync(join(root, file)));
const header =
  buffers
    .map(
      (bytes, i) =>
        'static const unsigned char part' +
        i +
        '[]={' +
        Array.from(bytes)
          .join(',')
          .replace(/(.{1,1000},)/g, '$1\n') +
        '};',
    )
    .join('\n') +
  '\nstatic const struct {LPCWSTR path; const unsigned char *bytes; DWORD len;} assets[]={\n' +
  runtime
    .map(
      (file, i) =>
        '{L' + JSON.stringify(file.replaceAll('/', '\\')) + ', part' + i + ', sizeof(part' + i + ')}',
    )
    .join(',\n') +
  '\n};\n';
writeFileSync(join(out, 'assets.h'), header);
for (const file of ['desktop.c', 'control.h', 'assist.h', 'desktop.rc'])
  copyFileSync(join(root, file), join(out, file));
const run = (tool, args) =>
  execFileSync(tool, args, { cwd: out, stdio: ['ignore', 'inherit', 'inherit'] });
const zig = process.env.ZIG || 'zig';
run('magick', [
  '-size',
  '256x256',
  'xc:none',
  '-fill',
  '#bfaaff',
  '-draw',
  "path 'M 12 217 L 102 38 Q 128 -6 154 38 L 244 217 L 192 217 L 128 77 L 61 217 Z M 83 217 L 128 121 L 154 179 L 134 217 Z'",
  '-define',
  'icon:auto-resize=128,64,48,32,16',
  'aether.ico',
]);
run(zig, ['rc', '/fo', 'desktop.res', '--', 'desktop.rc']);
run(zig, [
  'cc',
  '-target',
  'x86_64-windows-gnu',
  '-Os',
  'desktop.c',
  'desktop.res',
  '-o',
  'Aether.exe',
  '-Wl,--subsystem,windows',
  '-luser32',
  '-ladvapi32',
  '-lole32',
  '-lgdi32',
  '-lcrypt32',
  '-s',
]);
const exe = readFileSync(join(out, 'Aether.exe'));
const pe = exe.readUInt32LE(60);
if (exe.readUInt16LE(pe + 4) !== 0x8664 || exe.readUInt16LE(pe + 24 + 68) !== 2)
  throw Error('Expected Windows x64 GUI executable');
for (const [i, bytes] of buffers.entries())
  if (!exe.includes(bytes)) throw Error('Missing ' + runtime[i]);
const digest = createHash('sha256').update(exe).digest('hex');
writeFileSync(join(out, 'SHA256SUMS.txt'), digest + '  Aether.exe\n');
console.log('Built dist/Aether.exe with', buffers.length, 'embedded files. SHA-256', digest);
