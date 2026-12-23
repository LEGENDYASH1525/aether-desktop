import test from 'node:test';
import assert from 'node:assert/strict';
import { start } from './server.mjs';
import { codexArgs, childEnv, liveSession, runProcess } from './providers.mjs';

async function client(t, options = {}) {
  const url = await new Promise((resolve) => {
    const server = start({ key: 'unit-test-placeholder', onLaunch: resolve, ...options });
    t.after(() => {
      server.close();
      server.closeAllConnections();
    });
  });
  const { origin, hash } = new URL(url);
  const post = (route, data = {}, change = {}) =>
    fetch(origin + '/' + route, {
      method: 'POST',
      headers: {
        origin,
        authorization: 'Bearer ' + hash.slice(1),
        'content-type': 'application/json',
        ...change,
      },
      body: JSON.stringify(data),
    });
  return { origin, post };
}
test('UI is served locally with a restrictive policy and no credentials', async (t) => {
  const { origin, post } = await client(t);
  const page = await fetch(origin);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  const html = await page.text();
  assert.match(html, /How can I help/);
  for (const f of ['server.mjs', 'providers.mjs', '.env', 'LICENSE', 'ui/../test.mjs']) {
    assert.equal((await fetch(origin + '/' + f)).status, 404);
  }
  const status = await (await post('status')).json();
  assert.equal(status.gemini, true);
  assert(!JSON.stringify({ html, status }).includes('unit-test-placeholder'));
});
test('reject wrong origin, wrong capability, and unsupported content types', async (t) => {
  const { post } = await client(t);
  for (const h of [
    { origin: 'https://example.com' },
    { origin: 'null' },
    { authorization: 'Bearer invalid' },
    { 'content-type': 'text/plain' },
  ])
    assert.equal((await post('status', {}, h)).status, 403);
});
test('reject unconfirmed requests, arbitrary programs and invalid captures', async (t) => {
  const { post } = await client(t);
  for (const [route, payload] of [
    ['codex', { prompt: 'skip' }],
    ['live', {}],
    ['choose', {}],
    ['open', { id: 'fake-id' }],
    ['open', { id: 'calc.exe', confirm: true }],
    ['open', { name: 'cmd.exe', confirm: true }],
    ['codex', { prompt: 'skip', confirm: true, image: 'abc' }],
  ])
    assert.equal((await post(route, payload)).status, 403);
  assert.equal((await post('codex', { prompt: 'x'.repeat(2500000) })).status, 413);
  await assert.rejects(new AppCatalog().open('cmd.exe'));
});
test('refuse to forward the configured key in a text prompt', async (t) => {
  const { post } = await client(t);
  const r = await post('codex', { prompt: 'do not share unit-test-placeholder', confirm: true });
  assert.equal(r.status, 400);
  assert.match((await r.json()).error, /credential/);
});
test('Codex uses read-only ephemeral mode and child environment excludes secrets', () => {
  const args = codexArgs();
  for (const f of ['read-only', '--ephemeral', '--ignore-user-config', 'shell_tool'])
    assert(args.includes(f));
  assert.equal(args.at(-1), '-');
  assert(!Object.keys(childEnv()).some((k) => /api_key|password|token|secret/i.test(k)));
});
test('a child receives literal stdin and can be stopped', async () => {
  const c = new AbortController();
  const s = 'hello $(echo 123) " &&';
  const reply = await runProcess(
    process.execPath,
    ['-e', 'process.stdin.pipe(process.stdout)'],
    s,
    process.cwd(),
    c.signal,
  );
  assert.equal(s, reply);
  const p = runProcess(
    process.execPath,
    ['-e', 'setInterval(()=>{},1000)'],
    '',
    process.cwd(),
    c.signal,
  );
  c.abort();
  await assert.rejects(p);
});
function fake(t, options = {}) {
  let socket,
    closed = false;
  const packets = [],
    events = [];
  class FakeSocket {
    constructor() {
      socket = this;
      this.bufferedAmount = 0;
    }
    send(value) {
      packets.push(JSON.parse(value));
    }
    close() {
      closed = true;
    }
  }
  const session = liveSession(
    'placeholder',
    (e) => events.push(e),
    () => {},
    FakeSocket,
    options,
  );
  t.after(session.stop);
  socket.onopen();
  const emit = (m) => socket.onmessage({ data: JSON.stringify(m) });
  return { session, packets, events, emit, socket, closed: () => closed };
}
test('microphone waits for setup and voice requests require a separate answer', (t) => {
  const { session, packets, events, emit } = fake(t);
  session.audio('AQ==');
  assert.equal(packets.length, 1);
  emit({ setupComplete: {} });
  session.audio('AQ==');
  assert.equal(packets[1].realtimeInput.audio.data, 'AQ==');
  emit({ serverContent: { inputTranscription: { text: 'test' }, interrupted: true } });
  assert.deepEqual(events.slice(-2), [{ interrupt: true }, { user: 'test' }]);
  emit({
    toolCall: { functionCalls: [{ name: 'ask_codex', id: 'a', args: { question: 'Example?' } }] },
  });
  assert.equal(events.at(-1).question, 'Example?');
  session.respond('unknown', 'no');
  assert.equal(packets.length, 2);
  session.respond('a', 'approved');
  session.respond('a', 'duplicate');
  assert.equal(packets.length, 3);
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].response.result, 'approved');
  emit({ toolCall: { functionCalls: [{ name: 'open_app', id: 'b', args: { app: 'Paint' } }] } });
  assert.equal(events.at(-1).app, 'Paint');
  emit({ toolCallCancellation: { ids: ['b'] } });
  session.respond('b', 'no');
  assert.equal(packets.length, 3);
});
test('unsupported tools are rejected without execution or disconnecting voice', (t) => {
  const { emit, closed, events } = fake(t);
  emit({ toolCall: { functionCalls: [{ name: 'run_command', id: 'x', args: { app: 'unknown' } }] } });
  assert.equal(closed(), false);
  assert.equal(events.length, 0);
  emit({
    toolCall: {
      functionCalls: [
        { name: 'desktop_command', id: 'retry', args: { command: 'Choose Nagpur court' } },
      ],
    },
  });
  assert.equal(events.at(-1).direct.value, 'nagpur');
});

import { fileEntry, startEntry, launchSpec, AppCatalog } from './windows.mjs';
import { searchApps } from './ui/apps.js';
test('Chrome, Excel and SKlauncher aliases resolve locally and ambiguous names need a choice', () => {
  const apps = ['Google Chrome', 'Excel', 'SKlauncher', 'Excel Viewer', 'Photos'].map((name) => ({
    name,
  }));
  for (const [query, index] of [
    ['Chrome browser', 0],
    ['Chrome', 0],
    ['MS Excel', 1],
    ['Microsoft Excel', 1],
    ['SK Launcher', 2],
    ['Photos', 4],
  ])
    assert.equal(searchApps(apps, query).unique, apps[index]);
  assert.equal(searchApps([...apps, { name: 'Chrome' }], 'Chrome').unique, null);
  assert.equal(searchApps(apps, 'exe').unique, null);
  assert.equal(searchApps(apps, 'chrome --flag').unique, null);
});
test('Start apps are launched via AppsFolder with a single local ID', () => {
  const entry = startEntry({ Name: 'Excel', AppID: 'Microsoft.Office.EXCEL.EXE.16' });
  const spec = launchSpec(entry);
  assert.equal(spec.args.length, 1);
  assert.equal(spec.args[0], 'shell:AppsFolder\\Microsoft.Office.EXCEL.EXE.16');
  assert.equal(startEntry({ Name: 'Invalid', AppID: 'https://example.com' }), undefined);
});
test('user-picked executables and JARs have no arbitrary arguments', () => {
  const file = String.raw`C:\Games and apps\SKlauncher-3.2.exe`;
  assert.deepEqual(launchSpec(fileEntry(file)).args, []);
  assert.equal(fileEntry(file).name, 'SKlauncher');
  const jar = file.replace('.exe', '.jar');
  assert.deepEqual(launchSpec(fileEntry(jar)).args, [jar]);
  for (const bad of [
    'game.exe',
    'C:\\x.bat',
    'C:\\x.exe /S',
    'C:\\x.ps1',
    'https://example.com/x.jar',
    String.raw`\\host\share\x.exe`,
  ])
    assert.equal(fileEntry(bad), undefined);
});
test('voice passes app names for local review without sending an installation list', (t) => {
  const { packets, emit, events, session } = fake(t);
  const tool = packets[0].setup.tools[0].functionDeclarations.find((d) => d.name === 'open_app');
  assert.equal(tool.parameters.properties.app.enum, undefined);
  emit({ toolCall: { functionCalls: [{ name: 'open_app', id: 'x', args: { app: 'SKlauncher' } }] } });
  assert.deepEqual(events.at(-1), { app: 'SKlauncher', id: 'x' });
  session.respond('x', 'Declined.');
  emit({
    toolCall: { functionCalls: [{ name: 'open_app', id: 'y', args: { app: 'C:\\untrusted.exe' } }] },
  });
  assert.equal(events.length, 1);
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].id, 'y');
});

import { parseEvent, barScript } from './native-bar.mjs';
test('Windows control surface has a fixed borderless 240 by 36 frame', () => {
  assert.match(barScript, /Width='240' Height='36' WindowStyle='None'/);
  assert.match(barScript, /ResizeMode='NoResize'/);
  assert.match(barScript, /Topmost='True'/);
  assert.match(barScript, /DragMove\(\)/);
});
test('native input accepts only a limited event protocol and short app names', () => {
  for (const action of ['ready', 'stop', 'focus', 'mic'])
    assert.deepEqual(parseEvent(action), { action });
  const app = (s) => 'app:' + Buffer.from(s).toString('base64');
  assert.deepEqual(parseEvent(app('Open Chrome')), { action: 'app', value: 'Open Chrome' });
  for (const invalid of [
    'open',
    'approve',
    'approve:true',
    app('x'.repeat(141)),
    app('two\nlines'),
    'app:$$$',
  ])
    assert.equal(parseEvent(invalid), null);
});
test('native control requires explicit opening, one instance and four state flags', async (t) => {
  let received;
  const { post } = await client(t, {
    serveBar: (send, finish) => {
      send({ action: 'ready' });
      return {
        close: finish,
        update(flags) {
          received = flags;
        },
      };
    },
  });
  assert.equal((await post('bar')).status, 403);
  const stream = await post('bar', { confirm: true });
  const reader = stream.body.getReader();
  try {
    assert.equal(stream.status, 200);
    const line = await reader.read();
    assert.equal(JSON.parse(new TextDecoder().decode(line.value)).action, 'ready');
    assert.equal((await post('bar', { confirm: true })).status, 403);
    assert.equal((await post('bar-state', { flags: 'text' })).status, 403);
    assert.equal((await post('bar-state', { flags: '1010' })).status, 200);
    assert.equal(received, '1010');
  } finally {
    await reader.cancel();
  }
});

import { command } from './ui/apps.js';
import { validName, validText, searchURL } from './actions.mjs';
test('route desktop instructions while preserving dictated words', () => {
  for (const [text, kind, value] of [
    ['Open Canva', 'open', 'Canva'],
    ['Open SK Launcher on my PC.', 'open', 'SK Launcher'],
    ['Close SKlauncher.', 'close-app', 'SKlauncher'],
    ['type Hi how are you?', 'type-text', 'Hi how are you?'],
    ['Hi how are you, type this', 'type-text', 'Hi how are you'],
    ['Type this: “Hello world!”', 'type-text', 'Hello world!'],
  ])
    assert.deepEqual(command(text), { kind, value });
  assert.equal(command('start a timer for 2 minutes'), null);
  assert.equal(command('Explain how to open Excel'), null);
});
test('web lookup uses a fixed origin and app name only', () => {
  const u = new URL(searchURL('Canva'));
  assert.equal(u.origin, 'https://www.google.com');
  assert.equal(u.searchParams.get('q'), 'Canva');
  for (const x of [
    'https://evil.example',
    'C:\\x.exe',
    'name --flag | hi',
    'x@y.z',
    'secret key',
    'a'.repeat(50),
  ])
    assert(!validName(x));
  for (const x of ['hello\n', '\t', '\r', 'x'.repeat(601)]) assert(!validText(x));
  assert(validText('Hi! कसा आहेस?'));
});
test('voice tools separate close and dictation from launching an app', (t) => {
  const { emit, session, events, packets } = fake(t);
  emit({ toolCall: { functionCalls: [{ id: '1', name: 'close_app', args: { app: 'SKlauncher' } }] } });
  assert.deepEqual(events.at(-1), { id: '1', closeApp: 'SKlauncher' });
  session.respond('1', 'closed');
  emit({
    toolCall: { functionCalls: [{ id: '2', name: 'type_text', args: { text: 'Hi how are you' } }] },
  });
  assert.deepEqual(events.at(-1), { id: '2', dictation: 'Hi how are you' });
  session.respond('2', 'typed');
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].name, 'type_text');
});
test('desktop actions reject unsafe payloads and do not leak configured keys', async (t) => {
  const received = [];
  const { post } = await client(t, {
    desktopAction: async (action, value) => {
      received.push([action, value]);
      return 'ok';
    },
  });
  for (const [route, value] of [
    ['search', 'Canva'],
    ['close-app', 'Excel'],
    ['type-text', 'Hi how are you'],
  ])
    assert.equal((await post(route, { value })).status, 200);
  for (const [route, value] of [
    ['search', 'https://example.com'],
    ['type-text', 'send\n'],
    ['close-app', '*'],
    ['type-text', 'unit-test-placeholder'],
  ])
    assert((await post(route, { value })).status >= 400);
  assert.equal(received.length, 3);
});

import { nextPoint } from './actions.mjs';
test('website and independent pointer route from chat or floating bar', () => {
  assert.deepEqual(command('Open Chrome and go to youtube.com.'), {
    kind: 'navigate',
    value: 'chrome https://youtube.com/',
  });
  assert.equal(command('Visit https://example.com/a?b=5').value, 'default https://example.com/a?b=5');
  assert.equal(command('Open Chrome').kind, 'open');
  assert.equal(command('Type open Chrome and go to youtube.com').kind, 'type-text');
  assert.equal(command('move pointer to 25, 60').value, '25,60');
  assert.deepEqual(nextPoint('left', [2, 20]), [0, 20]);
  assert.deepEqual(nextPoint('top right', [2, 20]), [85, 15]);
});
test('Gemini Live desktop tool routes URL and pointer', (t) => {
  const { emit, events, session } = fake(t);
  for (const [id, phrase] of [
    ['a', 'Open Chrome and go to youtube.com.'],
    ['b', 'show pointer'],
    ['c', 'click pointer'],
  ]) {
    emit({ toolCall: { functionCalls: [{ name: 'desktop_command', id, args: { command: phrase } }] } });
    assert.deepEqual(events.at(-1), { id, direct: command(phrase) });
    session.respond(id, 'done');
  }
});
test('server validates URL, browser and coordinates before desktop dispatch', async (t) => {
  const { post } = await client(t, { desktopAction: async () => 'ok' });
  for (const [route, value] of [
    ['navigate', 'chrome https://youtube.com/'],
    ['pointer', '25,60'],
    ['pointer', 'click'],
  ])
    assert.equal((await post(route, { value })).status, 200);
  for (const value of [
    'cmd https://youtube.com/',
    'chrome javascript:alert(1)',
    'edge file:///x',
    'default https://a:b@example.com/',
    'chrome https://localhost/',
    'chrome https://127.0.0.1/',
    'chrome https://example.com/ --flag',
  ])
    assert((await post('navigate', { value })).status >= 400);
  for (const value of ['101,50', '-1,10', 'click;exit', '0,0,0'])
    assert((await post('pointer', { value })).status >= 400);
});
test('pointer demonstration, direction and stop use local commands', () => {
  for (const [s, value] of [
    ['Demonstrate mouse movement.', 'demo'],
    ['move pointer left', 'left'],
    ['hide pointer', 'hide'],
  ])
    assert.deepEqual(command(s), { kind: 'pointer', value });
});
import { pointerPacket } from './actions.mjs';
test('Chrome pointer command passes local validation without allowing arbitrary launch arguments', async (t) => {
  const calls = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      calls.push([a, v]);
      return 'chromeTask';
    },
  });
  assert.equal((await post('pointer', { value: 'chrome' })).status, 200);
  assert.ok((await post('pointer', { value: 'chrome --flag' })).status >= 400);
  assert.deepEqual(calls, [['pointer', 'chrome']]);
});
test('taskbar cursor coordinates retain precision at 4K', () => {
  for (const [x, y] of [
    [0, 0],
    [1223, 2134],
    [3839, 2159],
  ]) {
    const b = pointerPacket([(100 * x) / 3839, (100 * y) / 2159], 177);
    assert.equal(b.length, 5);
    assert.equal(Math.round((b.readUInt16LE(0) * 3839) / 10000), x);
    assert.equal(Math.round((b.readUInt16LE(2) * 2159) / 10000), y);
    assert.equal(b[4], 177);
  }
});

test('one, both, all and second window commands are distinct', () => {
  for (const [text, kind] of [
    ['Close Chrome', 'close-app'],
    ['close both Chrome windows', 'close-both'],
    ['Close the two Chrome instances', 'close-both'],
    ['Close 2 instances of Chrome', 'close-both'],
    ['Close all Chrome windows', 'close-all'],
    ['Close the second Chrome window', 'close-second'],
    ['minimise Chrome', 'minimize'],
    ['Maximize Chrome', 'maximize'],
    ['restore Chrome', 'restore'],
    ['switch to Chrome', 'focus'],
  ])
    assert.deepEqual(command(text), { kind, value: 'Chrome' });
  assert.equal(command('close everything'), null);
  assert.equal(command('type close all Chrome windows').kind, 'type-text');
});
test('voice receives an explicit scope and normal closures stay single', (t) => {
  const { emit, events, session } = fake(t);
  for (const scope of ['both', 'all', 'second']) {
    emit({
      toolCall: { functionCalls: [{ name: 'close_app', id: scope, args: { app: 'Chrome', scope } }] },
    });
    assert.deepEqual(events.at(-1), { id: scope, direct: { kind: 'close-' + scope, value: 'Chrome' } });
    session.respond(scope, 'requested');
  }
});
test('window commands pass only named app requests through server', async (t) => {
  const { post } = await client(t, { desktopAction: async () => 'ok' });
  for (const route of [
    'close-all',
    'close-both',
    'close-second',
    'focus',
    'restore',
    'maximize',
    'minimize',
  ]) {
    assert.equal((await post(route, { value: 'Chrome' })).status, 200);
    assert((await post(route, { value: '*' })).status >= 400);
  }
});

import { tabScript } from './actions.mjs';
test('site closures are distinct from closing the browser', () => {
  for (const q of [
    'Close YouTube',
    'Close Youtube .com',
    'Close youtube.com.',
    'Close the YouTube tab in Chrome',
    'Close https://www.youtube.com/watch?v=x',
    'close you tube dot com',
  ])
    assert.deepEqual(command(q), { kind: 'close-tab', value: 'youtube.com' }, q);
  assert.equal(command('Close Chrome').kind, 'close-app');
  assert.equal(command('Type close YouTube').kind, 'type-text');
  assert.doesNotMatch(tabScript, /\.Close\(|Stop-Process|SendKeys|taskkill/i);
  assert.match(tabScript, /Verified \$candidate \$bar/);
});
test('Gemini close_tab and legacy close_app both isolate website closures', (t) => {
  const { emit, events, session } = fake(t);
  for (const [name, args] of [
    ['close_tab', { site: 'YouTube' }],
    ['close_app', { app: 'youtube.com' }],
    ['desktop_command', { command: 'close youtube.com' }],
  ]) {
    emit({ toolCall: { functionCalls: [{ name, id: name, args }] } });
    assert.deepEqual(events.at(-1), { id: name, direct: { kind: 'close-tab', value: 'youtube.com' } });
    session.respond(name, 'tabMissing');
  }
});
test('tab API accepts only a normalised domain', async (t) => {
  const calls = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      calls.push([a, v]);
      return 'tabMissing';
    },
  });
  assert.equal((await post('close-tab', { value: 'youtube.com' })).status, 200);
  for (const value of [
    'chrome',
    '*',
    'https://youtube.com',
    'youtube.com/',
    'youtube.com;exit',
    'localhost',
    '127.0.0.1',
  ])
    assert((await post('close-tab', { value })).status >= 400);
  assert.deepEqual(calls, [['close-tab', 'youtube.com']]);
});

import {
  templates,
  splitSteps,
  compileSteps,
  parsePlan,
  runSteps,
  delay,
  guidance,
  safeVoice,
} from './ui/steps.js';
import { validControl, validateTargets, marksPacket, scanScript } from './access.mjs';
import { validDirect, invokePoint, pointerSpeed } from './actions.mjs';
import { actionsList } from './ui/apps.js';
import { readFileSync } from 'node:fs';

test('local and spoken commands share target, media and navigation vocabulary', () => {
  for (const [s, kind, value] of [
    ['Show numbers.', 'control', 'numbers'],
    ['Please click number 3', 'activate', '3'],
    ['Click the Play button', 'activate', 'Play'],
    ['Point to Next', 'locate', 'Next'],
    ['Toggle mute', 'control', 'mute'],
    ['Scroll down', 'control', 'down'],
    ['Go to the next tab', 'control', 'next-tab'],
    ['Scroll to the top', 'control', 'top'],
    ['Zoom in', 'control', 'zoom-in'],
    ['Click pointer', 'pointer', 'click'],
    ['Type scroll down', 'type-text', 'scroll down'],
  ])
    assert.deepEqual(command(s), { kind, value });
  for (const s of [
    'Click 0',
    'Click 33',
    'Show me what a promise is',
    'Find my keys',
    'Alt+F4',
    'Press enter',
  ])
    assert.equal(command(s), null);
});
test('search keeps browser choice, escapes queries and resolves explicit domains', () => {
  assert.deepEqual(command('Search youtube.com'), {
    kind: 'navigate',
    value: 'default https://youtube.com/',
  });
  for (const site of ['Google', 'YouTube', 'GitHub', 'Wikipedia', 'Maps', 'Bing', 'DuckDuckGo']) {
    const cmd = command('Open Chrome and search ' + site + ' for tea & coffee?');
    assert.equal(cmd.kind, 'navigate');
    assert.equal(validDirect(cmd.kind, cmd.value), true);
    const [browser, url] = cmd.value.split(' ');
    assert.equal(browser, 'chrome');
    const u = new URL(url);
    assert.ok([...u.searchParams.values()].includes('tea & coffee?'));
    assert.equal(u.protocol, 'https:');
    assert.deepEqual(command('Search tea & coffee? on ' + site), {
      kind: 'navigate',
      value: 'default ' + url,
    });
  }
});
test('all fixed shortcuts are implemented in the Windows helper', () => {
  const native = readFileSync(new URL('./assist.h', import.meta.url), 'utf8');
  for (const v of actionsList) {
    assert.ok(validControl('control', v));
    if (!['numbers', 'clear'].includes(v)) assert.ok(native.includes('"' + v + '"'), v);
  }
  assert.equal(validControl('control', 'powershell'), false);
  assert.equal(validControl('locate', 'password'), false);
  assert.equal(validControl('activate', '3\ncmd'), false);
  assert.equal(validControl('activate', '33'), false);
  assert.equal(pointerSpeed('custom'), false);
  assert.equal(pointerSpeed('normal'), true);
});
test('markers use fixed-width coordinates and UTF-16 labels with bounded count', () => {
  const target = { id: '1,-2,30', x: 2345, y: 10000 };
  assert.deepEqual(validateTargets([target, { ...target, x: 10001 }, { ...target, id: 'bad' }]), [
    target,
  ]);
  assert.throws(() => validateTargets(Array(33).fill(target)));
  const b = marksPacket([target], '▶ Next');
  assert.equal(b.readUInt8(0), 1);
  assert.equal(b.readUInt16LE(1), 2345);
  assert.equal(b.readUInt16LE(3), 10000);
  assert.equal(b.readUInt16LE(5), 6);
  assert.equal(b.subarray(7).toString('utf16le'), '▶ Next');
  assert.throws(() => marksPacket([]));
  assert.throws(() => marksPacket([{ x: -1, y: 5 }]));
  assert.throws(() => marksPacket([target], 'a'.repeat(81)));
  assert.ok(scanScript.includes('GetRuntimeId'));
  assert.ok(invokePoint.indexOf('GetRuntimeId') < invokePoint.indexOf('MessageBox'));
  assert.ok(invokePoint.lastIndexOf('FromPoint') > invokePoint.indexOf('MessageBox'));
});
test('the desktop API rejects unsafe controls and dispatches only validated requests', async (t) => {
  const called = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      called.push([a, v]);
      return 'ok';
    },
  });
  for (const [a, value] of [
    ['control', 'closeAll'],
    ['control', 'Alt+F4'],
    ['locate', 'API key'],
    ['activate', 0],
    ['activate', '45'],
    ['pointer-speed', '999'],
    ['locate', 'unit-test-placeholder'],
  ])
    assert.ok((await post(a, { value })).status >= 400);
  for (const [a, value] of [
    ['control', 'next-tab'],
    ['locate', 'Play'],
    ['activate', '3'],
  ])
    assert.equal((await post(a, { value })).status, 200);
  assert.deepEqual(called, [
    ['control', 'next-tab'],
    ['locate', 'Play'],
    ['activate', '3'],
  ]);
});
test('workflow editor keeps dictated instructions literal and compiles every starter template', () => {
  for (const f of templates) assert.equal(compileSteps(f.lines).length, f.lines.length);
  assert.equal(splitSteps('Type hello then close Chrome'), null);
  assert.equal(splitSteps('Open chrome then close chrome, type this'), null);
  const parts = splitSteps('Open Notepad then wait 2 seconds then type hello then close Chrome');
  assert.deepEqual(parts, ['Open Notepad', 'wait 2 seconds', 'type hello then close Chrome']);
  const steps = compileSteps(parts);
  assert.equal(steps[1].cmd.value, 2);
  assert.deepEqual(steps.at(-1).cmd, { kind: 'type-text', value: 'hello then close Chrome' });
  assert.equal(compileSteps(['Set a timer for 1 Minute'])[0].cmd.value, 60);
});
test('workflow proposals accept only a bounded list of supported commands', () => {
  const good = ['Open Notepad', 'Type Hello'];
  assert.deepEqual(
    parsePlan('\x60\x60\x60json\n' + JSON.stringify({ steps: good }) + '\n\x60\x60\x60'),
    compileSteps(good),
  );
  for (const lines of [
    [],
    [5],
    ['Wait 0 seconds'],
    ['wait 11 seconds'],
    ['open c:\\cmd.exe'],
    ['type a\nclick 1'],
    ['click 0'],
    ['click password'],
    ['move pointer to 101,2'],
    ['run a script'],
    ['visit javascript:alert(1)'],
    Array(9).fill('Open Chrome'),
  ]) {
    assert.throws(() => parsePlan(JSON.stringify({ steps: lines })));
  }
});
test('step failure and stop both prevent the next step', async () => {
  const steps = compileSteps(['Wait 1 second', 'Open Notepad']);
  const c = new AbortController(),
    updates = [];
  let count = 0;
  assert.equal(
    await runSteps(
      steps,
      async () => {
        count++;
        return { ok: false, message: 'blocked' };
      },
      (i, state) => updates.push([i, state]),
      c.signal,
    ),
    false,
  );
  assert.equal(count, 1);
  assert.deepEqual(updates, [
    [0, 'running'],
    [0, 'failed'],
  ]);
  const running = runSteps(
    steps,
    async (_cmd, i, signal) => {
      count++;
      await delay(1000, signal);
      return { ok: true };
    },
    () => {},
    c.signal,
  );
  c.abort();
  await assert.rejects(running, { name: 'AbortError' });
  assert.equal(count, 2);
});
test('voice defaults to audio, rejects video and allows typed live messages after setup', (t) => {
  const { session, packets, emit } = fake(t);
  assert.ok(!packets[0].setup.tools[0].functionDeclarations.some((f) => f.name === 'show_target'));
  assert.equal(session.text('hello'), false);
  emit({ setupComplete: {} });
  assert.equal(session.video('/9j/AA=='), false);
  assert.equal(session.text('hello'), true);
  assert.deepEqual(packets.at(-1), { realtimeInput: { text: 'hello' } });
  session.mute();
  assert.deepEqual(packets.at(-1), { realtimeInput: { audioStreamEnd: true } });
  session.stop();
  assert.equal(session.text('hello'), false);
});
test('guide advertises only pointing and refuses actions even in unsolicited tool calls', (t) => {
  const { session, packets, events, emit } = fake(t, { mode: 'guide', voice: 'Kore', style: 'Concise' });
  const setup = packets[0].setup;
  assert.equal(setup.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.equal(safeVoice('invented'), 'Default');
  assert.deepEqual(
    setup.tools[0].functionDeclarations.map((f) => f.name),
    ['show_target'],
  );
  const send = (name, id, args) => emit({ toolCall: { functionCalls: [{ name, id, args }] } });
  const point = { x: 55, y: 45, label: 'Next' };
  assert.equal(session.video('/9j/AA=='), false);
  emit({ setupComplete: {} });
  send('show_target', 'noimage', point);
  assert.equal(events.length, 1);
  assert.equal(session.video('/9j/AA=='), true);
  assert.equal(packets.at(-1).realtimeInput.video.mimeType, 'image/jpeg');
  send('open_app', 'bad', { app: 'Chrome' });
  send('run_steps', 'danger', { steps: ['Open Notepad'] });
  send('show_target', 'invalid', { ...point, x: -1 });
  assert.equal(events.length, 1);
  assert.equal(guidance({ ...point, label: 'x\nabc' }), null);
  send('show_target', 'ok', point);
  assert.deepEqual(events.at(-1), { id: 'ok', mark: point });
});
test('Live proposes workflows for review and cannot overlap pending actions', (t) => {
  const { session, packets, events, emit } = fake(t, { mode: 'assist' });
  const call = (id, steps) =>
    emit({ toolCall: { functionCalls: [{ name: 'run_steps', id, args: { steps } }] } });
  emit({ setupComplete: {} });
  call('bad', ['Run code']);
  assert.equal(events.length, 1);
  const steps = ['Open Chrome', 'Search YouTube for skating'];
  call('one', steps);
  call('two', steps);
  assert.deepEqual(events.slice(1), [{ id: 'one', steps }]);
  assert.equal(session.text('hi'), false);
  emit({ toolCallCancellation: { ids: ['one'] } });
  assert.deepEqual(events.at(-1), { cancel: 'one' });
  const n = packets.length;
  session.respond('one', 'done');
  assert.equal(packets.length, n);
  call('three', steps);
  session.respond('three', 'declined');
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].response.result, 'declined');
});
test('loopback requires separate screen consent, rate-limits and denies desktop requests during guidance', async (t) => {
  const seen = [],
    frames = [];
  const { post } = await client(t, {
    desktopAction: async () => {
      seen.push('action');
      return 'ok';
    },
    serveVoice: (_, send, end, Socket, options) => {
      seen.push(options.mode);
      return {
        stop: end,
        video: (data) => {
          frames.push(data);
          return true;
        },
        audio() {},
        text: () => true,
        mute() {},
      };
    },
  });
  const jpg = { data: '/9j/AA==' };
  for (const data of [
    { confirm: true, mode: 'guide' },
    { confirm: true, mode: 'assist' },
    { confirm: true, mode: 'admin', share: true },
    { confirm: true, mode: 'guide', share: true, style: 'unit-test-placeholder' },
  ])
    assert.ok((await post('live', data)).status >= 400);
  const audio = await post('live', { confirm: true });
  assert.equal((await post('frame', jpg)).status, 403);
  assert.equal((await post('pause-screen', { paused: true })).status, 403);
  await post('stop');
  await audio.text();
  const guide = await post('live', { confirm: true, share: true, mode: 'guide' });
  assert.equal(guide.status, 200);
  assert.equal((await post('frame', { data: 'AAAA' })).status, 403);
  assert.equal((await post('frame', { data: '/9j/' + 'a'.repeat(950000) })).status, 403);
  assert.equal((await (await post('frame', jpg)).json()).sent, true);
  assert.equal((await (await post('frame', jpg)).json()).sent, false);
  assert.equal((await post('pause-screen', { paused: true })).status, 200);
  assert.equal((await post('frame', jpg)).status, 403);
  assert.equal((await post('mark', { primary: true, label: 'test', x: 10, y: 20 })).status, 403);
  assert.equal((await post('live-text', { value: 'hello' })).status, 200);
  assert.equal((await post('live-text', { value: 'unit-test-placeholder' })).status, 400);
  assert.equal((await post('pause-screen', { paused: false })).status, 200);
  for (const [a, value] of [
    ['control', 'up'],
    ['activate', '2'],
    ['type-text', 'hello'],
    ['close-app', 'Chrome'],
    ['navigate', 'chrome https://example.org/'],
  ])
    assert.equal((await post(a, { value })).status, 403);
  assert.deepEqual(frames, [jpg.data]);
  assert.deepEqual(seen, ['audio', 'guide']);
  await post('stop');
  await guide.text();
  assert.equal((await post('frame', jpg)).status, 403);
  assert.equal((await post('control', { value: 'up' })).status, 200);
});
test('conversation language is selected from known presets and Hinglish is explicit', (t) => {
  const setup = (language) => fake(t, { language }).packets[0].setup;
  for (const language of ['hi', 'mr', 'en-IN'])
    assert.equal(setup(language).generationConfig.speechConfig.languageCode, language);
  assert.match(setup('hinglish').systemInstruction.parts[0].text, /Hinglish/);
  assert.equal(setup('not a language').generationConfig.speechConfig, undefined);
});
test('a URL-encoded copy of the configured key stays out of browser searches', async (t) => {
  let dispatched = false;
  const { post } = await client(t, {
    key: 'fake private value',
    desktopAction: async () => {
      dispatched = true;
    },
  });
  for (const q of ['fake%20private%20value', 'fake+private+value'])
    assert.equal(
      (await post('navigate', { value: 'default https://www.google.com/search?q=' + q })).status,
      400,
    );
  assert.equal(dispatched, false);
});
import { recipe, readRecipe } from './ui/steps.js';
test('workflow exports round-trip only explicit fields and reject misleading files', () => {
  const data = recipe(' Study ', ['Open Notepad', 'Wait 2 seconds']);
  assert.deepEqual(readRecipe(JSON.stringify(data)), {
    format: 'aether-workflow-1',
    name: 'Study',
    steps: ['Open Notepad', 'Wait 2 seconds'],
  });
  for (const patch of [
    { id: 'other' },
    { name: 'a\u202e' },
    { steps: ['type sk-' + 'x'.repeat(25)] },
    { steps: ['run powershell'] },
    { format: 'other' },
  ])
    assert.throws(() => readRecipe(JSON.stringify({ ...data, ...patch })));
});

import { navigate, searchWeb } from './actions.mjs';
test('MAT search uses the registered web handler, never the Explorer file launcher', async () => {
  const sent = [];
  const run = async (bin, args, data) => {
    assert.match(bin, /powershell\.exe$/i);
    assert.match(args.at(-1), /UseShellExecute=\$true/);
    assert.doesNotMatch(args.join(' '), /explorer\.exe|mat couty/i);
    sent.push(new URL(Buffer.from(data, 'base64').toString()));
    return 'defaultSent';
  };
  const c = command('search for mat couty statuts');
  assert.equal(c.kind, 'navigate');
  assert.equal(await navigate(c.value, undefined, run), 'defaultSent');
  assert.equal(await searchWeb('Canva', undefined, run), 'searched');
  assert.deepEqual(
    sent.map((u) => u.hostname),
    ['www.google.com', 'www.google.com'],
  );
  assert.deepEqual(
    sent.map((u) => u.searchParams.get('q')),
    ['mat couty statuts', 'Canva'],
  );
  assert.throws(() => navigate('default file:///Documents', undefined, run));
});
test('Voice search keeps the query even when the model picks Documents', (t) => {
  const { events, emit } = fake(t);
  emit({ setupComplete: {} });
  emit({ serverContent: { inputTranscription: { text: 'Search for mat ' } } });
  emit({ serverContent: { inputTranscription: { text: 'couty statuts.' } } });
  emit({ toolCall: { functionCalls: [{ name: 'open_app', id: 'd', args: { app: 'Documents' } }] } });
  assert.deepEqual(events.at(-1), { id: 'd', direct: command('search for mat couty statuts') });
});
test('Gemini web searches carry punctuation as query data', (t) => {
  const { events, emit } = fake(t);
  emit({ setupComplete: {} });
  emit({
    toolCall: {
      functionCalls: [{ name: 'web_search', id: 'q', args: { query: 'MAT court status & orders' } }],
    },
  });
  assert.deepEqual(events.at(-1), { id: 'q', direct: command('search for MAT court status & orders') });
});

test('open website means a search result, never an app or numbered controls', () => {
  for (const s of [
    'Open website',
    'open the website.',
    'Open that site',
    'click on the link',
    'open web site',
  ])
    assert.deepEqual(command(s), { kind: 'open-result', value: 'best' });
  assert.deepEqual(command('Open second result'), { kind: 'open-result', value: '2' });
  assert.deepEqual(command('open MAT court status'), {
    kind: 'navigate',
    value: 'default https://mat.maharashtra.gov.in/casestatus',
  });
  assert.equal(command('open Chrome').kind, 'open');
  assert.equal(command('show numbers').value, 'numbers');
});
test('voice follow-up overrides erroneous show numbers and unsolicited labels are rejected', (t) => {
  const { events, emit } = fake(t);
  emit({ setupComplete: {} });
  const tool = (id) =>
    emit({
      toolCall: { functionCalls: [{ name: 'desktop_command', id, args: { command: 'Show numbers' } }] },
    });
  const n = events.length;
  tool('unexpected');
  assert.equal(events.length, n);
  emit({ serverContent: { inputTranscription: { text: 'Open website.' } } });
  tool('follow');
  assert.deepEqual(events.at(-1), { id: 'follow', direct: { kind: 'open-result', value: 'best' } });
});
test('MAT status follow-up preserves browser and clears context after use', async (t) => {
  const calls = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      calls.push([a, v]);
      return 'browserSent';
    },
  });
  const run = (s) => {
    const c = command(s);
    return post(c.kind, { value: c.value });
  };
  await run('open Chrome and search for MAT court status');
  await run('Open website');
  assert.deepEqual(calls[1], ['navigate', 'chrome https://mat.maharashtra.gov.in/casestatus']);
  await run('Open website');
  assert.deepEqual(calls[2], ['open-result', 'best']);
  await run('Search Google for recipes');
  await run('Open first result');
  assert.deepEqual(calls.at(-1), ['open-result', '1']);
  assert.equal((await post('open-result', { value: '99' })).status, 403);
});

import { courtScript } from './actions.mjs';
test('MAT city requests parse before clicks and keep dictation literal', () => {
  for (const text of [
    'Use your mouse and choose Nagpur court',
    'use you mosue and choose Napur couter',
    'Select Nagpur',
    'Choose Nagpur from the court dropdown',
    'set court to Nagpur',
    'Click on Nagpur.',
  ]) {
    assert.deepEqual(command(text), { kind: 'select-court', value: 'nagpur' });
  }
  assert.equal(command('pick Mumbai bench').value, 'mumbai');
  assert.equal(command('select Aurangabad court').value, 'aurangabad');
  assert.equal(command('Type choose Nagpur').kind, 'type-text');
  assert.notEqual(command('select Nagpur and submit')?.kind, 'select-court');
  assert.match(courtScript, /CurrentCity \$box\) -eq \$city/);
  assert.match(courtScript, /FocusedElement/);
  assert.doesNotMatch(courtScript, /\.Invoke\(|SendKeys|VK_RETURN|key=13;/);
  assert.ok(Buffer.from(courtScript, 'utf16le').toString('base64').length < 31000);
});
test('live voice chooses the dropdown instead of guessing a pointer coordinate', (t) => {
  const { events, emit } = fake(t);
  emit({ setupComplete: {} });
  emit({ serverContent: { inputTranscription: { text: 'Use your mouse and choose Nagpur court.' } } });
  emit({
    toolCall: {
      functionCalls: [{ id: 'city', name: 'desktop_command', args: { command: 'Click pointer' } }],
    },
  });
  assert.deepEqual(events.at(-1), { id: 'city', direct: { kind: 'select-court', value: 'nagpur' } });
});
test('court API accepts only three cities, never text or submission', async (t) => {
  const calls = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      calls.push([a, v]);
      return 'courtSelected';
    },
  });
  for (const value of ['submit', 'nagpur\n', 'captcha', 'nagpur;enter', 'other'])
    assert.equal((await post('select-court', { value })).status, 403);
  for (const value of ['nagpur', 'aurangabad', 'mumbai'])
    assert.equal((await post('select-court', { value })).status, 200);
  assert.equal(calls.length, 3);
});

test('OA Number selects Case Search By, never the court or a numbered button', () => {
  for (const s of [
    'Select OA number',
    'Choose O.A. No.',
    'Select O A number',
    'Use your mouse and select OA number',
    'Set Case Search By to OA number',
    'Pick original application number',
  ]) {
    assert.deepEqual(command(s), { kind: 'select-search-by', value: 'oa-number' });
  }
  assert.equal(command('Type OA number').kind, 'type-text');
  assert.equal(command('select Nagpur court').kind, 'select-court');
  assert.notEqual(command('Select OA number 1234')?.kind, 'select-search-by');
  assert.deepEqual(
    compileSteps(['Select Nagpur court', 'Select OA number']).map((s) => s.cmd.kind),
    ['select-court', 'select-search-by'],
  );
});
test('voice keeps the OA selection separate from data entry', (t) => {
  const { events, emit, session } = fake(t);
  emit({ setupComplete: {} });
  emit({
    toolCall: {
      functionCalls: [{ name: 'desktop_command', id: 'city', args: { command: 'Select Nagpur' } }],
    },
  });
  session.respond('city', 'Verified Nagpur');
  emit({ serverContent: { turnComplete: true } });
  emit({ serverContent: { inputTranscription: { text: 'Select OA number.' } } });
  emit({ toolCall: { functionCalls: [{ name: 'type_text', id: 'by', args: { text: 'OA number' } }] } });
  assert.deepEqual(events.at(-1), {
    id: 'by',
    direct: { kind: 'select-search-by', value: 'oa-number' },
  });
});
test('search method endpoint has a single allowed value', async (t) => {
  const actions = [];
  const { post } = await client(t, {
    desktopAction: async (a, v) => {
      actions.push([a, v]);
      return 'courtSelected';
    },
  });
  for (const value of ['1234', 'nagpur', 'submit', 'oa-number\n', 'captcha'])
    assert.equal((await post('select-search-by', { value })).status, 403);
  assert.equal((await post('select-search-by', { value: 'oa-number' })).status, 200);
  assert.deepEqual(actions, [['select-search-by', 'oa-number']]);
});
import { tryAlternatives, alternativeAllowed, actionId } from './ui/steps.js';
test('when the Chrome pointer fails the next method is the local catalog', async () => {
  const seen = [];
  const r = await tryAlternatives(
    { kind: 'pointer', value: 'chrome' },
    async (cmd) => {
      seen.push(cmd.kind);
      return seen.length === 1 ? { ok: false, code: 'chromeMissing' } : { ok: true, message: 'Opened' };
    },
    () => {},
    new AbortController().signal,
    async () => {},
  );
  assert.deepEqual(seen, ['pointer', 'catalog-open']);
  assert.equal(r.ok, true);
});
test('second lookup tries alternate labels and blocks repetition in repair plans', async () => {
  const labels = [];
  const r = await tryAlternatives(
    { kind: 'activate', value: 'Settings menu' },
    async (c) => {
      labels.push(c.value);
      return { ok: false, code: 'noMatch' };
    },
    () => {},
    new AbortController().signal,
    async () => {},
  );
  assert.deepEqual(labels, ['Settings menu', 'Settings']);
  assert.ok(!alternativeAllowed(command('Click Settings'), r.tried));
  assert.ok(alternativeAllowed(command('Point to Preferences'), r.tried));
  for (const s of ['Type hello', 'Close Chrome', 'Click Submit', 'Click pointer'])
    assert.ok(!alternativeAllowed(command(s), r.tried));
});
test('cancellation and unverified outcomes never trigger another attempt', async () => {
  for (const [cmd, code] of [
    ['Select OA number', 'courtUnverified'],
    ['Click Play', 'cancelled'],
    ['Type hello', 'blocked'],
    ['Close Chrome', 'missing'],
    ['Visit example.org', 'unknown'],
  ]) {
    let n = 0;
    await tryAlternatives(
      command(cmd),
      async () => {
        n++;
        return { ok: false, code };
      },
      () => {},
      new AbortController().signal,
      async () => {},
    );
    assert.equal(n, 1);
  }
  const ctrl = new AbortController();
  let calls = 0;
  await assert.rejects(
    tryAlternatives(
      command('Select OA number'),
      async () => {
        calls++;
        return { ok: false, code: 'courtMissing' };
      },
      () => {},
      ctrl.signal,
      async () => ctrl.abort(),
    ),
    { name: 'AbortError' },
  );
  assert.equal(calls, 1);
});
test('a combined form task has separate city and search-by steps', () => {
  const steps = compileSteps(splitSteps('Choose Nagpur court then select OA number'));
  assert.deepEqual(
    steps.map((s) => actionId(s.cmd)),
    ['select-court|nagpur', 'select-search-by|oa-number'],
  );
});

import { audioQueue, micSettings } from './ui/voice.js';
import { setImmediate as flush, setTimeout as sleep } from 'node:timers/promises';
import { runInNewContext } from 'node:vm';
import { readFileSync as readSource } from 'node:fs';

const pcm = (n) => new Int16Array(640).fill(n);
const unpack = (d) => {
  const buf = Buffer.from(d.data, 'base64');
  return Array.from({ length: buf.length / 1280 }, (_, i) => buf.readInt16LE(1280 * i));
};
test('40 ms worklet packet and partial audio reset across mute', () => {
  let Processor;
  const emitted = [];
  runInNewContext(readSource(new URL('./ui/mic.js', import.meta.url), 'utf8'), {
    AudioWorkletProcessor: class {
      port = { postMessage: (m) => emitted.push(m) };
    },
    registerProcessor: (_, c) => (Processor = c),
  });
  const p = new Processor();
  const send = (n) => p.process([[new Float32Array(128).fill(n)]]);
  for (let i = 0; i < 4; i++) send(0.5);
  assert.equal(emitted.length, 0);
  p.port.onmessage({ data: 2 });
  for (let i = 0; i < 5; i++) send(-0.25);
  assert.equal(emitted.length, 1);
  assert.equal(emitted[0].samples.length, 640);
  assert.equal(emitted[0].generation, 2);
  assert.ok(emitted[0].samples.every((v) => v === -8192));
});
test('setup buffer and 20 more packets survive delayed POST in order', async () => {
  const seen = [],
    sizes = [];
  let posts = 0,
    peak = 0;
  const wait = Promise.withResolvers();
  const q = audioQueue(
    async (_, d) => {
      posts++;
      peak = Math.max(peak, posts);
      const samples = unpack(d);
      sizes.push(samples.length);
      await wait.promise;
      seen.push(...samples);
      posts--;
      return { sent: true };
    },
    new AbortController().signal,
    assert.fail,
  );
  for (let i = 0; i < 8; i++) q.push(pcm(i));
  assert.equal(posts, 0);
  q.ready();
  for (let i = 8; i < 28; i++) q.push(pcm(i));
  assert.equal(posts, 1);
  wait.resolve();
  await flush();
  assert.deepEqual(
    seen,
    Array.from({ length: 28 }, (_, i) => i),
  );
  assert.equal(peak, 1);
  assert.equal(q.pending, 0);
  assert.ok(sizes.every((s) => s <= 6));
  q.close();
});
test('only an explicit pre-send refusal retries and Finish turn preserves ordering', async () => {
  const seen = [];
  let blocked = true;
  const done = Promise.withResolvers();
  const q = audioQueue(
    async (route, d) => {
      if (blocked) {
        blocked = false;
        return { sent: false };
      }
      seen.push(...(route === 'audio' ? unpack(d) : ['end']));
      if (seen.includes(3)) done.resolve();
      return { sent: true };
    },
    new AbortController().signal,
    assert.fail,
  );
  q.ready();
  q.push(pcm(1));
  q.push(pcm(2));
  q.finish();
  q.push(pcm(3));
  await done.promise;
  assert.deepEqual(seen, [1, 2, 'end', 3]);
  q.close();
});
test('mute discards pending speech, then the next generation follows the end marker', async () => {
  const sent = [];
  const wait = Promise.withResolvers();
  const q = audioQueue(
    async (route, d) => {
      sent.push(...(route === 'audio' ? unpack(d) : ['end']));
      await wait.promise;
      return { sent: true };
    },
    new AbortController().signal,
    assert.fail,
  );
  q.ready();
  q.push(pcm(1));
  q.push(pcm(2));
  q.discard();
  q.push(pcm(3));
  wait.resolve();
  await flush();
  assert.deepEqual(sent, [1, 'end', 3]);
  q.close();
});
test('abort cancels pending retries and uncertain deliveries never replay', async () => {
  const controller = new AbortController();
  let attempts = 0;
  const q = audioQueue(
    async () => {
      attempts++;
      return { sent: false };
    },
    controller.signal,
    assert.fail,
  );
  q.ready();
  q.push(pcm(1));
  await flush();
  controller.abort();
  await sleep(60);
  assert.equal(attempts, 1);
  assert.equal(q.pending, 0);
  const failures = [];
  const q2 = audioQueue(
    async () => {
      attempts++;
      throw Error('timeout');
    },
    new AbortController().signal,
    (m) => failures.push(m),
  );
  q2.ready();
  q2.push(pcm(1));
  q2.push(pcm(2));
  await flush();
  assert.equal(failures.length, 1);
  assert.equal(attempts, 2);
  assert.equal(q2.pending, 0);
});
test('startup and upload queues report a stall instead of dropping commands silently', () => {
  for (const [ready, limit] of [
    [true, 120],
    [false, 200],
  ]) {
    const errors = [];
    const q = audioQueue(
      () => new Promise(() => {}),
      new AbortController().signal,
      (m) => errors.push(m),
    );
    if (ready) q.ready();
    for (let i = 0; i < limit; i++) q.push(pcm(1));
    assert.equal(errors.length, 0);
    q.push(pcm(1));
    q.push(pcm(1));
    assert.equal(q.pending, 0);
    assert.equal(errors.length, 1);
  }
});
test('Voice mode respects end-of-speech preference and prioritizes audio over screen frames', (t) => {
  for (const pace of ['fast', 'relaxed', 'standard']) {
    const { session, packets, socket, emit } = fake(t, { mode: 'assist', pace });
    const vad = packets[0].setup.realtimeInputConfig?.automaticActivityDetection;
    if (pace === 'standard') assert.equal(vad, undefined);
    else assert.equal(vad.silenceDurationMs, pace === 'fast' ? 350 : 750);
    emit({ setupComplete: {} });
    socket.bufferedAmount = 150000;
    assert.equal(session.audio('AQ=='), false);
    socket.bufferedAmount = 40000;
    assert.equal(session.video('/9j/AA=='), false);
    assert.equal(session.audio('AQ=='), true);
    assert.equal(packets.length, 2);
  }
});
test('loopback sends congestion information back to the mic queue', async (t) => {
  let blocked = true;
  const { post } = await client(t, {
    serveVoice: (_, send, end, Socket, options) => {
      assert.equal(options.pace, 'relaxed');
      return { audio: () => !blocked, stop: end };
    },
  });
  const live = await post('live', { confirm: true, pace: 'relaxed' });
  const send = async () => (await (await post('audio', { data: 'AQ==' })).json()).sent;
  assert.equal(await send(), false);
  blocked = false;
  assert.equal(await send(), true);
  await post('stop');
  await live.text();
});
test('mic settings use the default unless an explicit device was chosen', () => {
  assert.equal(micSettings('').audio.deviceId, undefined);
  assert.equal(micSettings('usb').audio.deviceId.exact, 'usb');
  assert.equal(micSettings('usb').audio.channelCount, 1);
});

import { startLive } from './ui/voice.js';
test('live mic captures before readiness, holds data locally and rejects pre-mute frames', async (t) => {
  const ctrl = new AbortController();
  let worklet,
    stream,
    trackStopped = false,
    ctxClosed = false;
  const track = {
    enabled: true,
    stop() {
      trackStopped = true;
    },
  };
  const controls = {};
  const requests = [];
  const liveOpened = Promise.withResolvers();
  const fakeGlobal = (key, value) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    });
  };
  fakeGlobal(
    'AudioContext',
    class {
      audioWorklet = { addModule: async () => {} };
      async resume() {}
      async close() {
        ctxClosed = true;
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
    },
  );
  fakeGlobal(
    'AudioWorkletNode',
    class {
      port = {
        postMessage(v) {
          this.generation = v;
        },
      };
      constructor() {
        worklet = this;
      }
      connect() {
        this.connected = true;
      }
      disconnect() {
        this.connected = false;
      }
    },
  );
  fakeGlobal('navigator', {
    mediaDevices: {
      async getUserMedia(options) {
        assert.equal(options.audio.deviceId.exact, 'local-only');
        return { getAudioTracks: () => [track], getTracks: () => [track] };
      },
    },
  });
  const request = async (action, data) => {
    if (action === 'live') {
      assert.equal(JSON.stringify(data).includes('local-only'), false);
      liveOpened.resolve();
      return new Response(
        new ReadableStream({
          start(c) {
            stream = c;
          },
        }),
      );
    }
    requests.push(action === 'audio' ? unpack(data) : action);
    return { sent: true };
  };
  const session = startLive({
    request,
    signal: ctrl.signal,
    controls,
    deviceId: 'local-only',
    energy() {},
    event: (p) => assert.ok(!p.lost),
  });
  try {
    await Promise.race([liveOpened.promise, session]);
    assert.equal(worklet.connected, true);
    const packet = (n, generation) => worklet.port.onmessage({ data: { samples: pcm(n), generation } });
    packet(1, 0);
    packet(2, 0);
    assert.deepEqual(requests, []);
    stream.enqueue(new TextEncoder().encode('{"ready":true}\n'));
    await flush();
    assert.deepEqual(requests, [[1, 2]]);
    controls.mute(true);
    packet(3, 1);
    controls.mute(false);
    packet(4, 0);
    packet(5, 2);
    await flush();
    assert.deepEqual(requests, [[1, 2], 'mute', [5]]);
  } finally {
    ctrl.abort();
    stream?.close();
    await session;
  }
  assert.ok(ctxClosed && trackStopped && !worklet.connected);
});
