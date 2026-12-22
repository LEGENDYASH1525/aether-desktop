import { browserURL, windowsAction, validName, validText } from './actions.mjs';
import { startBar } from './native-bar.mjs';
import { AppCatalog } from './windows.mjs';
import { pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { platform, totalmem, freemem } from 'node:os';
import {
  askCodex,
  askLocal,
  childEnv,
  codexCommand,
  dictate,
  liveSession,
  models,
} from './providers.mjs';

const win = platform() === 'win32';
const assets = [
  'index.html',
  'style.css',
  'app.js',
  'apps.js',
  'orb.js',
  'voice.js',
  'mic.js',
  'mark.svg',
];
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' };
const types = new Map(assets.map((n) => ['/' + n, mime[n.split('.')[1]]]));
const b64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
const errors = {
  codex: 'Codex could not answer. Check your Codex CLI version, sign-in and usage limits.',
  ollama: 'Check that Ollama is running and the selected model supports your input.',
  models: 'No local Ollama service detected on port 11434.',
  catalog: 'Unable to load Windows apps.',
  choose: 'Choose a trusted local EXE or JAR on this PC.',
  open: 'Windows could not start that app.',
  visit: 'Could not open that site. Try “open YouTube”.',
  'web-search': 'Try a short public Google search without links or private details.',
  'youtube-search': 'Try a short public YouTube search without links or private details.',
  dictate: 'No speech recognized. Check the Windows speech language pack and microphone.',
  live: 'Voice connection unavailable. Check your Gemini key.',
};

export function start({
  key = '',
  onLaunch = () => {},
  serveVoice = liveSession,
  desktopAction = win ? windowsAction : null,
  serveBar = win ? startBar : null,
} = {}) {
  const catalog = new AppCatalog();
  const token = randomBytes(32).toString('hex');
  let bar = null;
  let exitTimer;
  let origin,
    live,
    last = Date.now(),
    busy = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), geolocation=(), microphone=(self), display-capture=(self)',
    );
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; img-src 'self' data:; connect-src 'self'",
    );
    function json(code, obj) {
      if (res.destroyed || res.writableEnded) return;
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(obj));
    }
    const deny = () => json(403, { error: 'Reopen Aether from the launcher.' });
    if ('http://' + req.headers.host !== origin) return deny();
    if (req.method === 'GET') {
      const path = req.url === '/' ? '/index.html' : req.url;
      if (!types.has(path)) return json(404, {});
      try {
        const file = readFileSync(new URL('./ui' + path, import.meta.url));
        res.writeHead(200, { 'Content-Type': types.get(path) + '; charset=utf-8' });
        res.end(file);
      } catch {
        json(404, {});
      }
      return;
    }
    if (
      req.method !== 'POST' ||
      req.headers.origin !== origin ||
      req.headers.authorization !== 'Bearer ' + token ||
      req.headers['content-type'] !== 'application/json'
    )
      return deny();
    const action = req.url.slice(1);
    last = Date.now();
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = controller.signal;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 2400000) return json(413, { error: 'Capture too large. Choose a smaller window.' });
        chunks.push(chunk);
      }
      const d = JSON.parse(Buffer.concat(chunks).toString());
      if (!d || typeof d !== 'object') return deny();
      // A last check for a few common pasted credentials. Never log rejected text.
      if (
        [d.prompt, d.result, d.value].some(
          (x) =>
            typeof x === 'string' &&
            ((key && x.includes(key)) ||
              /(?:AIza[\w-]{32,}|sk-[\w-]{24,}|gh[pousr]_[\w]{30,}|github_pat_[\w]{25,}|-----BEGIN [^\n]*PRIVATE KEY-----)/.test(
                x,
              )),
        )
      )
        return json(400, { error: 'Possible credential detected. Remove secrets and try again.' });
      switch (action) {
        case 'depart':
          if (process.argv[2] === '--desktop') {
            clearTimeout(exitTimer);
            exitTimer = setTimeout(() => {
              bar?.close();
              live?.stop();
              server.close();
              server.closeAllConnections();
            }, 5000);
          }
          return json(200, { ok: true });
        case 'status':
          clearTimeout(exitTimer);
          return json(200, {
            win,
            desktop: process.argv[2] === '--desktop',
            nativeBar: !!serveBar,
            platform: platform(),
            codex: !!codexCommand(),
            gemini: !!key,
            free: freemem(),
            total: totalmem(),
          });
        case 'ping':
          return json(200, { ok: true });
        case 'models':
          return json(200, await models());
        case 'catalog':
          return json(200, await catalog.list(signal, d.refresh === true));
        case 'choose':
          if (d.confirm !== true) return deny();
          return json(200, { item: await catalog.choose(signal) });
        case 'visit':
        case 'web-search':
        case 'youtube-search':
        case 'search':
        case 'close-app':
        case 'type-text': {
          if (!desktopAction) return deny();
          if (action === 'type-text' || action === 'close-app') {
            if (!(action === 'type-text' ? validText(d.value) : validName(d.value))) return deny();
          } else browserURL(action, d.value);
          if (busy) return json(409, { error: 'A task is still running.' });
          busy = true;
          try {
            return json(200, { result: await desktopAction(action, d.value, signal, d.chrome === true) });
          } finally {
            busy = false;
          }
        }
        case 'open':
          if (!catalog.has(d.id)) return deny();
          return json(200, await catalog.open(d.id));
        case 'dictate':
        case 'ollama':
        case 'codex': {
          if (busy) return json(409, { error: 'A task is still running.' });
          if (
            action !== 'dictate' &&
            (typeof d.prompt !== 'string' ||
              !d.prompt.trim() ||
              d.prompt.length > 22000 ||
              (d.image !== undefined && (!b64(d.image) || !d.image.startsWith('/9j/'))))
          )
            return deny();
          if (action === 'codex' && d.confirm !== true) return deny();
          busy = true;
          try {
            const result = await (action === 'dictate'
              ? dictate(signal)
              : action === 'ollama'
                ? askLocal(d.model, d.prompt, d.image, signal)
                : askCodex(d.prompt, d.image, signal));
            return json(200, { result });
          } finally {
            busy = false;
          }
        }
        case 'bar': {
          if (!serveBar || bar || d.confirm !== true) return deny();
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.flushHeaders();
          const panel = serveBar(
            (e) => res.write(JSON.stringify(e) + '\n'),
            () => {
              if (bar === panel) bar = null;
              res.end();
            },
          );
          bar = panel;
          res.once('close', () => panel.close());
          return;
        }
        case 'bar-state':
          if (!bar || typeof d.flags !== 'string' || !/^[01]{4}$/.test(d.flags)) return deny();
          bar.update(d.flags);
          return json(200, { ok: true });
        case 'live': {
          if (live || !key || d.confirm !== true) return deny();
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.flushHeaders();
          const session = serveVoice(
            key,
            (p) => res.write(JSON.stringify(p) + '\n'),
            () => {
              if (live === session) live = null;
              res.end();
            },
            WebSocket,
            d.useCodex === true && !!codexCommand(),
          );
          live = session;
          res.once('close', () => session.stop());
          return;
        }
        case 'audio':
          if (!live || !b64(d.data) || d.data.length > 32000) return deny();
          live.audio(d.data);
          return json(200, { ok: true });
        case 'answer':
          if (!live || typeof d.result !== 'string') return deny();
          live.respond(d.id, d.result);
          return json(200, { ok: true });
        case 'stop':
          live?.stop();
          return json(200, { ok: true });
        default:
          return json(404, { error: 'Unknown action' });
      }
    } catch {
      if (res.headersSent) res.end();
      else json(400, { error: Object.hasOwn(errors, action) ? errors[action] : 'Request failed.' });
    }
  });
  const idle = setInterval(() => {
    if (!busy && !live && Date.now() - last > 180000) server.close();
  }, 30000);
  idle.unref();
  server.on('close', () => {
    clearInterval(idle);
    bar?.close();
    live?.stop();
  });
  return server.listen(0, '127.0.0.1', () => {
    origin = 'http://127.0.0.1:' + server.address().port;
    onLaunch(origin + '/#' + token);
  });
}

function launch(url) {
  const fallback = () => {
    if (process.argv[2] === '--desktop') process.exit(1);
    console.log('Private launch link (do not share):\n' + url);
  };
  if (process.argv.includes('--no-open')) return fallback();
  let exe = platform() === 'darwin' ? '/usr/bin/open' : 'xdg-open',
    args = [url];
  if (win) {
    const files = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA']
      .filter((k) => process.env[k])
      .flatMap((k) =>
        ['Microsoft/Edge', 'Google/Chrome', 'BraveSoftware/Brave-Browser'].map((dir, i) =>
          join(
            process.env[k] || '',
            '' + dir,
            'Application',
            ['msedge.exe', 'chrome.exe', 'brave.exe'][i],
          ),
        ),
      );
    exe = files.find((x) => existsSync(x));
    if (!exe) return fallback();
    args = ['--app=' + url, '--window-size=1220,820'];
  }
  const proc = spawn(exe, args, { env: childEnv(), detached: true, stdio: 'ignore' });
  proc.on('error', fallback);
  proc.on('exit', (code) => {
    if (code) fallback();
  });
  proc.unref();
}

if (import.meta.main ?? (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)) {
  if (+process.versions.node.split('.')[0] < 24) throw Error('Install Node.js 24 LTS or newer.');
  const key = process.env.GEMINI_API_KEY || '';
  delete process.env.GEMINI_API_KEY;
  console.log('Aether is running locally. Close this console to stop it.');
  start({ key, onLaunch: launch });
}
