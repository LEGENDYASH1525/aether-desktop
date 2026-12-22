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
function fake(t, useCodex = false) {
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
    useCodex,
  );
  t.after(session.stop);
  socket.onopen();
  const emit = (m) => socket.onmessage({ data: JSON.stringify(m) });
  return { session, packets, events, emit, closed: () => closed };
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
test('unsupported voice actions end the session without execution', (t) => {
  const { emit, closed, events } = fake(t);
  emit({ toolCall: { functionCalls: [{ name: 'run_command', id: 'x', args: { app: 'unknown' } }] } });
  assert(closed());
  assert.equal(events.length, 0);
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

import { command, searchEngine } from './ui/apps.js';
import { browserURL, validName, validText, searchURL } from './actions.mjs';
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
test('browser commands distinguish sites, video searches, Google and desktop operations', () => {
  for (const [text, kind, value, chrome = false] of [
    ['Search YouTube.com', 'visit', 'YouTube.com'],
    ['Search YouTube dot com please', 'visit', 'YouTube dot com'],
    ['Can you open You Tube?', 'visit', 'You Tube'],
    ['Open Chrome and then search YouTube.com.', 'visit', 'YouTube.com', true],
    ['Go to gmail.com', 'visit', 'gmail.com'],
    ['Search YouTube for Lofi', 'youtube-search', 'Lofi'],
    ['Search for C++ on YouTube in Chrome', 'youtube-search', 'C++', true],
    ['Search on YouTube for हिंदी गाने', 'youtube-search', 'हिंदी गाने'],
    ['Please search Google for red & blue', 'web-search', 'red & blue'],
    ['Look up nearby parks', 'web-search', 'nearby parks'],
    ['Search for example.com', 'web-search', 'example.com'],
  ]) assert.deepEqual(command(text), { kind, value, chrome });
  assert.deepEqual(command('Open Chrome'), { kind: 'open', value: 'Chrome' });
  assert.deepEqual(command('Type search YouTube.com'), { kind: 'type-text', value: 'search YouTube.com' });
  assert.equal(command('Explain how to search YouTube'), null);
  assert.equal(command('Google Chrome'), null);
});

test('follow-ups remember a destination and explicit searches take precedence', () => {
  const youtube = searchEngine(command('open YouTube'));
  assert.equal(youtube, 'youtube-search');
  for (const phrase of ['now search for jazz', 'Search there for jazz', 'look up jazz there']) {
    const cmd = command(phrase);
    assert.equal(searchEngine(cmd, youtube), 'youtube-search');
    assert.equal(cmd.value, 'jazz');
    assert.equal(searchEngine(cmd, null), 'web-search');
  }
  assert.equal(searchEngine(command('now search Google for jazz'), youtube), 'web-search');
  assert.equal(searchEngine(command('search for jazz'), youtube), 'web-search');
  assert.deepEqual(command('Open Chrome and go to YouTube and search for Jazz'), {
    kind: 'youtube-search', value: 'Jazz', chrome: true,
  });
  assert.equal(command('type now search for jazz').kind, 'type-text');
  assert.equal(command('How do I search there for music?'), null);
});

test('live timers accept whole seconds, cancellation and no unbounded values', (t) => {
  const { emit, events, session, closed, packets } = fake(t, true);
  const timer = (seconds) => emit({
    toolCall: { functionCalls: [{ name: 'set_timer', id: 'clock', args: { seconds } }] },
  });
  for (const seconds of [30, 86400, 0]) {
    timer(seconds);
    assert.deepEqual(events.at(-1), { id: 'clock', timer: seconds });
    session.respond('clock', 'Done');
  }
  for (const bad of [1.5, -1, 86401, '10', null]) timer(bad);
  assert.equal(events.length, 3);
  assert.equal(packets.length, 9);
  assert(!closed());
});

test('visits use known HTTPS hosts and searches encode one query', () => {
  for (const name of ['YouTube', 'you tube dot com', 'www.youtube.com', 'https://youtube.com/'])
    assert.equal(browserURL('visit', name), 'https://www.youtube.com/');
  assert.equal(browserURL('visit', 'Gmail.com'), 'https://mail.google.com/');
  assert.equal(browserURL('web-search', 'a & b#c'), 'https://www.google.com/search?q=a%20%26%20b%23c');
  assert.equal(browserURL('youtube-search', 'C++'), 'https://www.youtube.com/results?search_query=C%2B%2B');
  for (const value of ['youtube.com.example', 'https://youtube.com/watch', 'file:///C:/', 'localhost', null])
    assert.throws(() => browserURL('visit', value));
  for (const value of [' ', 'my password', 'a\nb', 'test@example.com', 'abc '.repeat(61), {}])
    assert.throws(() => browserURL('web-search', value));
  assert.throws(() => browserURL('other', 'hi'));
});

test('Live can open Chrome, browse, then ask Codex without another connection', (t) => {
  const { emit, session, events, packets, closed } = fake(t, true);
  const setup = packets[0].setup;
  assert.match(setup.systemInstruction.parts[0].text, /Codex handles reasoning/);
  assert(setup.tools[0].functionDeclarations.some((tool) => tool.name === 'browse'));
  const call = (id, name, args) => emit({ toolCall: { functionCalls: [{ id, name, args }] } });
  call('a', 'open_app', { app: 'Chrome' });
  assert.deepEqual(events.at(-1), { id: 'a', app: 'Chrome' });
  session.respond('a', 'Launch requested.');
  call('b', 'browse', { command: 'Search YouTube.com' });
  assert.deepEqual(events.at(-1), { id: 'b', browse: command('Search YouTube.com') });
  session.respond('b', 'Asked Chrome to open YouTube.');
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].name, 'browse');
  call('c', 'ask_codex', { question: 'Why is the sky blue?' });
  assert.equal(events.at(-1).question, 'Why is the sky blue?');
  session.respond('c', 'Declined.');
  call('d', 'browse', { command: 'close Chrome' });
  assert.equal(events.length, 3);
  assert.equal(packets.at(-1).toolResponse.functionResponses[0].id, 'd');
  assert(!closed());
});

test('paired Chrome and browse calls yield one cancellable action and two responses', (t) => {
  const { emit, session, events, packets } = fake(t);
  const calls = [
    { id: 'app', name: 'open_app', args: { app: 'Google Chrome' } },
    { id: 'web', name: 'browse', args: { command: 'search YouTube for Jazz' } },
  ];
  emit({ toolCall: { functionCalls: calls } });
  assert.deepEqual(events, [{ id: 'web', browse: { kind: 'youtube-search', value: 'Jazz', chrome: true } }]);
  session.respond('web', 'Requested.');
  assert.deepEqual(packets.at(-1).toolResponse.functionResponses.map((f) => f.id), ['app', 'web']);
  emit({ toolCall: { functionCalls: calls } });
  emit({ toolCallCancellation: { ids: ['app'] } });
  assert.deepEqual(events.at(-1), { cancel: 'web' });
  session.respond('web', 'late');
  assert.equal(packets.length, 2);
});

test('browser routes check the destination before invoking Windows', async (t) => {
  const received = [];
  const { post } = await client(t, {
    desktopAction: async (action, value, signal, chrome) => {
      received.push([action, value, chrome]);
      return chrome ? 'chrome' : 'default';
    },
  });
  assert.equal((await post('visit', { value: 'YouTube.com', chrome: true })).status, 200);
  assert.equal((await post('youtube-search', { value: 'Jazz' })).status, 200);
  assert.equal((await post('web-search', { value: 'A & B' })).status, 200);
  assert.equal((await post('visit', { value: 'file:///C:/' })).status, 400);
  assert.equal((await post('web-search', { value: 'unit-test-placeholder' })).status, 400);
  assert.deepEqual(received, [
    ['visit', 'YouTube.com', true],
    ['youtube-search', 'Jazz', false],
    ['web-search', 'A & B', false],
  ]);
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
