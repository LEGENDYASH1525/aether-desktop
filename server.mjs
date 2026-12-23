import { websiteRequest } from './ui/apps.js';
import { validControl } from './access.mjs';
import { guidance, safeVoice, safeLanguage } from './ui/steps.js';
import {
  windowsAction,
  validDirect,
  pointerSpeed,
  guideDesktop,
  clearOverlays,
  validName,
  validText,
} from './actions.mjs';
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
  'steps.js',
  'live-screen.js',
  'orb.js',
  'voice.js',
  'mic.js',
  'mark.svg',
];
const mime = { html: 'text/html', css: 'text/css', js: 'text/javascript', svg: 'image/svg+xml' };
const types = new Map(assets.map((n) => ['/' + n, mime[n.split('.')[1]]]));
function credentialLike(value, key) {
  if (typeof value !== 'string') return false;
  const check = (s) =>
    (key && s.includes(key)) ||
    /(?:AIza[\w-]{32,}|sk-[\w-]{24,}|gh[pousr]_[\w]{30,}|github_pat_[\w]{25,}|-----BEGIN [^\n]*PRIVATE KEY-----)/.test(
      s,
    );
  if (check(value)) return true;
  if (value.includes('%') || value.includes('+')) {
    try {
      return check(decodeURIComponent(value.replaceAll('+', ' ')));
    } catch {
      return false;
    }
  }
  return false;
}
const b64 = (s) => typeof s === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(s);
const errors = {
  codex: 'Codex could not answer. Check your Codex CLI version, sign-in and usage limits.',
  ollama: 'Check that Ollama is running and the selected model supports your input.',
  models: 'No local Ollama service detected on port 11434.',
  catalog: 'Unable to load Windows apps.',
  choose: 'Choose a trusted local EXE or JAR on this PC.',
  open: 'Windows could not start that app.',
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
  let recentMat = null;
  const catalog = new AppCatalog();
  const token = randomBytes(32).toString('hex');
  let bar = null,
    liveMode = '',
    lastFrame = 0,
    paused = false;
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
      if ([d.prompt, d.result, d.value, d.style, d.label].some((x) => credentialLike(x, key)))
        return json(400, { error: 'Possible credential detected. Remove secrets and try again.' });
      // When guide mode is connected even a forged tool packet cannot act.
      if (
        live &&
        liveMode === 'guide' &&
        ![
          'status',
          'ping',
          'depart',
          'bar',
          'bar-state',
          'stop',
          'cancel-controls',
          'frame',
          'pause-screen',
          'audio',
          'mute',
          'live-text',
          'mark',
          'answer',
        ].includes(action)
      )
        return deny();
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
        case 'cancel-controls':
          clearOverlays();
          return json(200, { ok: true });
        case 'pointer-speed':
          return pointerSpeed(d.value) ? json(200, { ok: true }) : deny();
        case 'mark':
          if (
            !live ||
            liveMode === 'audio' ||
            paused ||
            !lastFrame ||
            Date.now() - lastFrame > 6000 ||
            d.primary !== true ||
            !guidance(d)
          )
            return deny();
          return json(200, { ok: await guideDesktop(d, signal) });
        case 'control':
        case 'locate':
        case 'activate':
        case 'select-search-by':
        case 'select-court':
        case 'open-result':
        case 'close-tab':
        case 'navigate':
        case 'pointer':
        case 'search':
        case 'close-all':
        case 'close-both':
        case 'close-second':
        case 'minimize':
        case 'maximize':
        case 'restore':
        case 'focus':
        case 'close-app':
        case 'type-text': {
          if (
            !desktopAction ||
            !(['control', 'locate', 'activate'].includes(action)
              ? validControl(action, d.value)
              : [
                    'navigate',
                    'pointer',
                    'close-tab',
                    'open-result',
                    'select-court',
                    'select-search-by',
                  ].includes(action)
                ? validDirect(action, d.value)
                : action === 'type-text'
                  ? validText(d.value)
                  : validName(d.value))
          )
            return deny();
          if (busy) return json(409, { error: 'A task is still running.' });
          busy = true;
          try {
            let kind = action,
              value = d.value;
            if (
              action === 'open-result' &&
              value === 'best' &&
              recentMat &&
              Date.now() < recentMat.until
            ) {
              kind = 'navigate';
              value = recentMat.url;
            }
            recentMat = null;
            const result = await desktopAction(kind, value, signal, d.retry === true);
            if (kind === 'navigate' && ['browserSent', 'defaultSent'].includes(result)) {
              const [browser, address] = value.split(' ');
              const url = new URL(address);
              if (
                ['www.google.com', 'google.com', 'www.google.co.in', 'google.co.in'].includes(
                  url.hostname,
                ) &&
                url.pathname === '/search'
              ) {
                const site = websiteRequest('open ' + url.searchParams.get('q'));
                if (site?.kind === 'navigate')
                  recentMat = {
                    until: Date.now() + 120000,
                    url: site.value.replace(/^default /, browser + ' '),
                  };
              }
            }
            return json(200, { result });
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
          if (!bar || typeof d.flags !== 'string' || !/^[01]{3}[0-9]$/.test(d.flags)) return deny();
          bar.update(d.flags);
          return json(200, { ok: true });
        case 'live': {
          if (live || !key || d.confirm !== true) return deny();
          const mode = d.mode ?? 'audio';
          if (!['audio', 'assist', 'guide'].includes(mode) || (mode !== 'audio' && d.share !== true))
            return deny();
          if (d.style !== undefined && (typeof d.style !== 'string' || d.style.length > 360))
            return deny();
          liveMode = mode;
          lastFrame = 0;
          paused = false;
          res.writeHead(200, { 'Content-Type': 'application/x-ndjson' });
          res.flushHeaders();
          const session = serveVoice(
            key,
            (p) => res.write(JSON.stringify(p) + '\n'),
            () => {
              if (live === session) {
                live = null;
                liveMode = '';
                lastFrame = 0;
                clearOverlays();
              }
              res.end();
            },
            undefined,
            {
              mode,
              voice: safeVoice(d.voice),
              language: safeLanguage(d.language),
              pace: d.pace,
              style: d.style,
            },
          );
          live = session;
          // Populate the local launcher cache while the socket is connecting.
          if (mode !== 'guide' && process.platform === 'win32') catalog.list(signal).catch(() => {});
          res.once('close', () => session.stop());
          return;
        }
        case 'pause-screen':
          if (!live || liveMode === 'audio' || typeof d.paused !== 'boolean') return deny();
          paused = d.paused;
          lastFrame = 0;
          if (paused) clearOverlays();
          return json(200, { ok: true });
        case 'frame': {
          if (paused) return deny();
          if (
            !live ||
            liveMode === 'audio' ||
            !b64(d.data) ||
            !d.data.startsWith('/9j/') ||
            d.data.length > 950000
          )
            return deny();
          if (Date.now() - lastFrame < 950) return json(200, { sent: false });
          const sent = !!live.video(d.data);
          if (sent) lastFrame = Date.now();
          return json(200, { sent });
        }
        case 'mute':
          if (!live) return deny();
          live.mute();
          return json(200, { ok: true });
        case 'live-text':
          if (!live || typeof d.value !== 'string' || !d.value.trim() || d.value.length > 2500)
            return deny();
          return json(200, { sent: live.text(d.value) });
        case 'audio':
          if (!live || !b64(d.data) || d.data.length > 32000) return deny();
          return json(200, { ok: true, sent: live.audio(d.data) !== false });
        case 'answer':
          if (!live || typeof d.result !== 'string') return deny();
          live.respond(d.id, d.result);
          return json(200, { ok: true });
        case 'stop':
          recentMat = null;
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
    clearOverlays();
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
