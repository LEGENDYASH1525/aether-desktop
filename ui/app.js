import { searchApps, command, browserCommand, siteHost, searchEngine } from './apps.js';
import { animate } from './orb.js';
import { startLive } from './voice.js';

const icons = {
  wave: 'M3 10v4m4.5-8v12M12 2v20m4.5-15v10M21 9v6',
  history: 'M3 11a9 9 0 1 1 1.8 6.4M3 4v7h6M12 7v5l4 2',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  scan: 'M3 8V4a1 1 0 0 1 1-1h4m8 0h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M2 12h20',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 2.8q-1 .3-1 2M12 17h.01',
  settings:
    'M10 2h4l.6 2.7 2.1.9 2.4-1.4 2.7 2.7-1.4 2.4.9 2.1L24 12l-1 3-2.5.3-.9 2.1.9 2-3 2-2-1.4-2 .7L13 23h-3l-.7-2.4-2-.9-2.2 1.2-2.5-2.5 1.1-2.2-.7-2.1-2.5-.6V10L3 9.5l.9-2.1-1-2 2.6-2.3 2.1 1.2 1.8-.5ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
  mute: 'M11 4 5 9H2v6h3l6 5zM16 9l6 6m0-6-6 6',
  volume: 'M11 4 5 9H2v6h3l6 5zM15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mini: 'M3 4h18v16H3zM11 11h7v6h-7z',
  down: 'm6 9 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  x: 'm6 6 12 12M6 18 18 6',
  monitor: 'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2M12 17v4m-4 0h8',
  timer: 'M20 14a8 8 0 1 1-16 0 8 8 0 0 1 16 0M10 2h4M12 14l3-4m4-3 1.5-1.5',
  code: 'm7 7-5 5 5 5m10-10 5 5-5 5M14 4l-4 16',
  mic: 'M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1m-7 7v4',
  up: 'M12 20V4m-7 7 7-7 7 7',
  stop: 'M6 6h12v12H6z',
  copy: 'M9 9h12v12H9zM5 15H3V3h12v2',
  check: 'm4 12 5 5 11-11',
};
let pip;
const $ = (id) => document.getElementById(id) || pip?.document.getElementById(id);
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function icon(target, name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', icons[name]);
  svg.append(path);
  target.replaceChildren(svg);
  if (target.title) target.setAttribute('aria-label', target.title);
}
document.querySelectorAll('[data-i]').forEach((n) => icon(n, n.dataset.i));
const orb = animate($('orb'), $('welcome')),
  box = $('prompt'),
  chat = $('chat'),
  modal = document.querySelector('dialog'),
  body = $('body');
const token = location.hash.slice(1) || sessionStorage.getItem('session');
history.replaceState(null, '', '/');
if (token) sessionStorage.setItem('session', token);
let status = {},
  preferChrome = false,
  lastEngine = null,
  provider = 'tools',
  model = '',
  attachment = '',
  speech = false,
  task = null,
  live = false,
  micTrack = null,
  liveId = null;
let sessions = [[]],
  items = sessions[0],
  expiry = 0,
  tick,
  toastTimer,
  relay = null,
  cloudPending = false;
const titles = { tools: 'Local tools', codex: 'Codex', ollama: 'Ollama' };
async function request(action, data = {}, signal, stream = false) {
  const res = await fetch('/' + action, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(data),
    signal,
  });
  if (res.ok && stream) return res;
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Connection failed.');
  return result;
}
function notify(s) {
  $('toast').textContent = s;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($('toast').hidden = true), 4100);
}
function panel(title) {
  $('toast').hidden = true;
  $('dtitle').textContent = title;
  body.replaceChildren();
  if (!modal.open) modal.showModal();
  updateBar();
}
function note(s) {
  body.append(el('p', s));
}
function button(label, fn, cls = '') {
  const b = el('button', label, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
}
function row(i, title, sub, fn) {
  const b = button('', fn, 'row'),
    d = el('div', title);
  icon(b, i);
  if (sub) d.append(el('small', sub));
  b.append(d);
  body.append(b);
  return b;
}
function primary(s, f) {
  body.append(button(s, f, 'primary'));
}
let decide = null;
function close() {
  if (decide) {
    decide(false);
    decide = null;
  }
  modal.close();
  updateBar();
}
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  close();
});
function approval(title, description, label, preview = '', img = '') {
  if (modal.open) return Promise.resolve(false);
  panel(title);
  note(description);
  if (img) {
    const n = el('img');
    n.src = img;
    n.alt = 'Capture to send';
    body.append(n);
  }
  if (preview) body.append(el('div', preview, 'preview'));
  return new Promise((resolve) => {
    body.append(button('Cancel', close));
    primary(label, () => {
      resolve(true);
      close();
    });
    decide = resolve;
  });
}
function showChat() {
  const visible = items.length > 0;
  if ($('welcome').hidden !== visible) orb.refresh();
  $('welcome').hidden = visible;
  chat.hidden = !visible;
  chat.scrollTop = chat.scrollHeight;
}
function draw(m) {
  const n = el('section', null, 'msg' + (m.mine ? ' mine' : '')),
    p = el('p', m.text);
  if (m.mine) n.append(p);
  else {
    const logo = el('span', null, 'avatar');
    logo.setAttribute('aria-label', 'Aether');
    icon(logo, 'wave');
    const d = el('div'),
      copy = button('', async () => {
        try {
          await navigator.clipboard.writeText(m.text);
          notify('Reply copied.');
        } catch {
          notify('Select the text to copy it.');
        }
      });
    copy.title = 'Copy reply';
    icon(copy, 'copy');
    d.append(p, copy);
    n.append(logo, d);
  }
  chat.append(n);
  showChat();
  return p;
}
function add(text, mine = false) {
  const m = { text, mine };
  items.push(m);
  return { node: draw(m), m };
}
function say(text) {
  add(text);
  if (!speech || live || !window.speechSynthesis) return;
  const voice = speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en'));
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text.slice(0, 1200));
  u.voice = voice;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}
function setProvider(p, id = '') {
  provider = p;
  model = id;
  $('model').textContent = titles[p];
  $('sub').textContent =
    p === 'tools'
      ? 'Speak or type a command to get started.'
      : p === 'codex'
        ? 'Ask Codex a question or give Aether a command.'
        : 'Connected to ' + id;
  close();
}
function providers() {
  panel('Choose assistant');
  row('grid', 'Local tools', 'Offline commands, timers and Windows apps', () => setProvider('tools'));
  row(
    'code',
    'Codex',
    status.codex ? 'CLI detected · approval before every request' : 'Needs the signed-in Codex CLI',
    code,
  );
  row('wave', 'Ollama', 'Use a model installed on this computer', async () => {
    panel('Local models');
    note('Looking for Ollama…');
    try {
      const list = await request('models');
      if (!modal.open || $('dtitle').textContent !== 'Local models') return;
      body.replaceChildren();
      note(
        'Choose a local model you trust. Use a vision model for screenshots. Ollama may have its own cloud settings.',
      );
      if (!list.length) note('Install a local model in Ollama first.');
      list.forEach((name) => row('wave', name, '127.0.0.1', () => setProvider('ollama', name)));
    } catch {
      if (!modal.open || $('dtitle').textContent !== 'Local models') return;
      body.replaceChildren();
      note('Start Ollama on this computer, then try again.');
    }
    row('down', 'Back', '', providers);
  });
  row(
    'mic',
    'Gemini Live',
    status.gemini ? 'Voice session · online' : 'Optional · enter key at startup',
    () => {
      close();
      gemini();
    },
  );
}
function code() {
  if (!status.codex) {
    panel('Connect Codex');
    note(
      'Install the official Codex CLI and sign in with codex login outside Aether. Restart Aether to detect it. Never enter a password or token in chat.',
    );
    row('grid', 'Use local tools', '', () => setProvider('tools'));
    return;
  }
  setProvider('codex');
  box.focus();
  notify('Codex selected. Review each prompt before sending.');
}
function tools() {
  panel('Tools');
  row('scan', 'Capture a window', 'One still image · preview before sharing', () => {
    close();
    capture();
  });
  row('timer', 'Set a timer', 'Choose a preset or duration', timer);
  row('wave', 'Control computer', 'Floating app launcher and microphone', () => {
    close();
    floatControls();
  });
  row('grid', 'Launch an app', 'Search Windows or choose an EXE or JAR', () => {
    close();
    launch();
  });
  row('monitor', 'System summary', 'Operating system and memory', () => {
    close();
    local('system info');
  });
  row('mic', 'Voice options', 'Choose local dictation or Gemini Live', voiceMenu);
  row('code', 'Choose assistant', 'Local tools, Codex or Ollama', providers);
}
function sessionsMenu() {
  panel('Session history');
  note('In memory only. Reloading the app clears this list.');
  for (const list of sessions)
    row(
      'history',
      list[0]?.text.slice(0, 68) || 'New session',
      list.length + ' messages' + (list === items ? ' · current' : ''),
      () => {
        stop();
        remove();
        preferChrome = false;
        lastEngine = null;
        items = list;
        chat.replaceChildren();
        items.forEach(draw);
        showChat();
        box.value = '';
        resize();
        close();
      },
    );
  body.append(
    button('Clear all sessions', () => {
      stop();
      sessions = [[]];
      items = sessions[0];
      reset();
      close();
    }),
  );
}
function reset() {
  stop();
  preferChrome = false;
  lastEngine = null;
  remove();
  chat.replaceChildren();
  showChat();
  box.value = '';
  resize();
}
function fresh() {
  if (items.length) {
    items = [];
    sessions.unshift(items);
  }
  reset();
  box.focus();
}
function settings() {
  panel('Settings');
  row('wave', 'Core color', ['Iris', 'Ember', 'Lagoon'][orb.palette], () => {
    orb.color((orb.palette + 1) % 3);
    settings();
  });
  row('mini', 'Animation', orb.motionOn ? 'On' : 'Off', () => {
    orb.motion(!orb.motionOn);
    box.closest('main').classList.toggle('still', !orb.motionOn);
    updateBar();
    settings();
  });
  row('mic', 'Voice input', 'Windows or Gemini Live', voiceMenu);
  row('volume', 'Read replies aloud', speech ? 'On · local voice' : 'Off', () => {
    sound();
    settings();
  });
  row('history', 'Session history', 'Temporary · clear conversations', sessionsMenu);
  note(
    'No analytics. No saved chat log. App preferences reset when you reload. Online services have their own data policies.',
  );
}
function help() {
  panel('Quick guide');
  note(
    'Try “open Chrome”, then “search YouTube dot com” and “now search for lofi”. Say “search Google for coffee shops” to switch back. Browser commands work in chat, voice and the floating bar. Use only public search terms.',
  );
  note(
    'For broader questions, choose Codex or Ollama from the top menu. Only the current message and any attached preview are submitted. Include the relevant code in the prompt.',
  );
  note(
    'Space opens voice when the message box is unfocused. Ctrl+K gives you Windows dictation and timers. Esc stops the current request.',
  );
  row('grid', 'Browse tools', '', tools);
}
function sound() {
  if (!window.speechSynthesis) return notify('Speech output is unavailable.');
  const b = $('sound');
  speech = !speech;
  if (!speech) speechSynthesis.cancel();
  b.title = speech ? 'Mute replies' : 'Read replies aloud';
  icon(b, speech ? 'volume' : 'mute');
  notify(
    speech
      ? speechSynthesis.getVoices().some((v) => v.localService && v.lang.startsWith('en'))
        ? 'Local voice enabled.'
        : 'No local English voice detected.'
      : 'Spoken replies off.',
  );
}
function chooseApplication(query = '', initialList = null) {
  panel('Launch an app');
  return new Promise((resolve) => {
    const ctrl = new AbortController();
    const finish = (item) => {
      resolve(item);
      close();
    };
    decide = () => {
      ctrl.abort();
      resolve(null);
    };
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'Search this PC…';
    input.setAttribute('aria-label', 'Search applications');
    input.value = query;
    const info = el('p', 'Reading the Windows Start menu…');
    const results = el('section', null, 'results');
    const more = button(
      'Choose and open EXE or JAR…',
      async () => {
        more.disabled = true;
        info.textContent =
          'Choose a trusted program in the Windows dialog. It will be available until Aether exits.';
        try {
          const { item } = await request('choose', { confirm: true }, ctrl.signal);
          if (ctrl.signal.aborted) return;
          if (item) finish(item);
          else render();
        } catch (e) {
          info.textContent = e.message;
        } finally {
          more.disabled = false;
        }
      },
      'row',
    );
    const refresh = button('Refresh', () => load(true));
    const actions = el('section', null, 'app-actions');
    actions.append(more, refresh);
    body.append(input, actions, info, results);
    let entries = [],
      limited = false;
    function render() {
      const { matches } = searchApps(entries, input.value);
      results.replaceChildren();
      info.textContent =
        (limited ? 'Start menu unavailable. Showing fallback apps. ' : '') +
        (matches.length
          ? matches.length + ' local matches. Select one to open it now.'
          : 'No matches. Change your search or choose a program above.');
      for (const item of matches) {
        const b = button('', () => finish(item), 'row');
        icon(b, 'grid');
        const label = el('div', item.name);
        label.append(el('small', item.kind + ' · ' + item.detail));
        b.append(label);
        results.append(b);
      }
    }
    async function load(reload) {
      input.disabled = refresh.disabled = more.disabled = true;
      results.replaceChildren();
      info.textContent = 'Reading the Windows Start menu…';
      try {
        const list =
          (!reload && initialList) || (await request('catalog', { refresh: reload }, ctrl.signal));
        if (ctrl.signal.aborted) return;
        entries = list.entries;
        limited = list.limited;
        const { unique } = searchApps(entries, query);
        if (unique && !reload) return finish(unique);
        render();
      } catch (e) {
        info.textContent = e.message;
      } finally {
        input.disabled = refresh.disabled = more.disabled = false;
        if (!ctrl.signal.aborted) {
          input.focus();
          input.select();
        }
      }
    }
    input.oninput = render;
    load(false);
  });
}
let lookup = null;
async function launch(query = '', voice = null) {
  if (!status.win) {
    notify('App launching requires Windows.');
    return 'Windows required.';
  }
  const canceled = () => voice && (voice.ctrl.signal.aborted || voice.id !== liveId);
  lookup?.abort();
  const controller = (lookup = new AbortController());
  let item, list;
  if (query) {
    try {
      list = await request('catalog', {}, controller.signal);
      if (controller.signal.aborted || canceled() || modal.open) return 'Canceled.';
      const { unique, matches } = searchApps(list.entries, query);
      item = unique;
      if (!matches.length && query.trim()) {
        try {
          const { result } = await request('search', { value: query }, controller.signal);
          if (!voice) say(reports[result]);
          return reports[result];
        } catch {
          if (controller.signal.aborted || canceled()) return 'Canceled.';
          if (!voice) notify('Search unavailable. Choose a program locally.');
        }
      }
    } catch {
      if (controller.signal.aborted || canceled()) return 'Canceled.';
    }
  }
  if (!item) {
    if (modal.open || controller.signal.aborted || canceled()) return 'Canceled.';
    jumpBack();
    item = await chooseApplication(query, list);
  }
  if (!item || controller.signal.aborted || canceled()) return 'No app selected.';
  try {
    await request('open', { id: item.id }, voice?.ctrl.signal);
    if (canceled() || controller.signal.aborted) return 'Canceled.';
    lastEngine = null;
    if (searchApps([item], 'Chrome').unique) preferChrome = true;
    else if (/^(?:Microsoft Edge|Edge|Brave(?: Browser)?|(?:Mozilla )?Firefox)$/i.test(item.name))
      preferChrome = false;
    if (!voice) say('Asked Windows to open ' + item.name + '.');
    return 'Launch requested. Window appearance is not verified.';
  } catch {
    if (!voice) say('Windows could not start ' + item.name + '. Try refreshing the app list.');
    return 'Launch failed.';
  }
}
const reports = {
  closed: 'Sent a normal close request. Check for any save prompt.',
  multiple: 'Several windows match. Nothing was closed.',
  missing: 'I couldn’t find a matching open window.',
  blocked: 'That target is unavailable or protected.',
  typed: 'Inserted the text without pressing Enter.',
  searched: 'Asked your default browser to search Google for the app.',
};
async function desktopCommand(cmd, voice = null) {
  if (cmd.kind === 'open') return launch(cmd.value, voice);
  if (cmd.kind === 'follow-search') cmd = { ...cmd, kind: searchEngine(cmd, lastEngine) };
  const typing = cmd.kind === 'type-text';
  const browsing = ['visit', 'web-search', 'youtube-search'].includes(cmd.kind);
  const label = browsing ? 'Opening the browser…' : typing ? 'Choose a field…' : 'Looking for the app…';
  const ctrl = voice ? (relay = new AbortController()) : begin(label);
  if (voice) running(label);
  let result = 'Canceled.';
  try {
    if (!status.win) throw Error('Desktop commands require Windows.');
    if (typing) {
      for (let n = 3; n > 0; n--) {
        if (ctrl.signal.aborted) return result;
        running('Click the target field · typing in ' + n + 's');
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (ctrl.signal.aborted) return result;
      running('Inserting text…');
    }
    const chrome = browsing && (cmd.chrome || preferChrome);
    const reply = await request(cmd.kind, { value: cmd.value, chrome }, ctrl.signal);
    if (ctrl.signal.aborted) return result;
    result = reports[reply.result] || 'Action unavailable.';
    if (browsing) {
      const browser = reply.result === 'chrome' ? 'Chrome' : 'your default browser';
      const where = cmd.kind === 'visit' ? siteHost(cmd.value)
        : cmd.kind === 'youtube-search' ? 'YouTube results' : 'Google results';
      result = 'Asked ' + browser + ' to open ' + where + '.';
      preferChrome = reply.result === 'chrome';
      lastEngine = searchEngine(cmd);
    }
    if (reply.result === 'closed' && /^(?:google )?chrome(?: browser)?$/i.test(cmd.value))
      preferChrome = false;
    if (reply.result === 'closed') lastEngine = null;
    if (typing && reply.result === 'blocked')
      result =
        'Click an editable field outside Aether, then try again. Password fields and terminals are blocked.';
  } catch (e) {
    if (ctrl.signal.aborted) return result;
    if (browsing || !status.win) result = e.message;
    else result = typing
      ? 'Text entry failed. Try a short line in a focused Windows editor.'
      : 'Could not complete the Windows request.';
  } finally {
    if (task === ctrl) stopTask();
    if (relay === ctrl) {
      relay = null;
      if (live) running(liveStatus());
    }
  }
  if (!voice && !ctrl.signal.aborted) say(result);
  return result;
}

function timer() {
  panel('Set a timer');
  for (const n of [5, 15, 25])
    row('timer', n + ' minutes', n === 25 ? 'Focus session' : '', () => {
      close();
      startTimer(n * 60);
    });
  const input = el('input');
  input.type = 'number';
  input.min = '1';
  input.max = '1440';
  input.placeholder = 'Custom minutes (1–1440)';
  input.required = true;
  input.setAttribute('aria-label', 'Custom minutes');
  body.append(input);
  primary(expiry ? 'Replace timer' : 'Start timer', () => {
    if (input.reportValidity()) {
      close();
      startTimer(+input.value * 60);
    }
  });
}
function cancelTimer() {
  clearInterval(tick);
  expiry = 0;
  $('timebox').hidden = true;
}
function startTimer(seconds) {
  if (!Number.isInteger(seconds) || seconds < 1 || seconds > 86400)
    return notify('Choose 1 second to 24 hours.');
  cancelTimer();
  expiry = Date.now() + seconds * 1000;
  $('timebox').hidden = false;
  const update = () => {
    const left = Math.ceil((expiry - Date.now()) / 1000);
    $('count').textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    if (left <= 0) {
      cancelTimer();
      say('Time’s up!');
      notify('Timer finished.');
    }
  };
  tick = setInterval(update, 250);
  update();
}
const duration = /^(?:(?:set|start) (?:a )?timer (?:for )?|timer )?(\d+) ?(s|seconds?|m|minutes?|h|hours?)(?: timer)?$/;
function isLocalCommand(text) {
  const q = text.toLowerCase().replace(/[.?!]+$/, '');
  return duration.test(q) ||
    /^(?:system info|what(?:'s| is) the (?:time|date)(?: today)?|help|capture screen|screenshot)$/.test(q) ||
    /^(?:(?:set|start|stop|cancel) (?:a )?)?timer$/.test(q);
}
async function local(text) {
  const q = text
    .trim()
    .toLowerCase()
    .replace(/[.?!]+$/, '');
  const t = q.match(duration);
  if (t) {
    startTimer(+t[1] * { s: 1, m: 60, h: 3600 }[t[2][0]]);
    return;
  }
  if (/^(cancel|stop) timer$/.test(q)) {
    cancelTimer();
    return say('Timer cleared.');
  }
  if (q.includes('timer')) return timer();
  const app = q.match(/^(?:please )?(?:open|launch|start) (?:the )?(.+?)(?: please)?$/);
  if (app) return launch(app[1]);
  if (q === 'system info' || q.includes('memory')) {
    const s = await request('status'),
      gb = (n) => (n / 2 ** 30).toFixed(1);
    return say(
      (s.win ? 'Windows' : s.platform) +
        ' · ' +
        gb(s.free) +
        ' GB free of ' +
        gb(s.total) +
        ' GB memory.',
    );
  }
  if (/\b(time|date|today|day)\b/.test(q))
    return say(new Date().toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' }));
  if (['hello', 'hi', 'hey', 'namaste'].includes(q))
    return say(
      'Hi! I can start a timer, check memory or open a Windows app. Choose a model above for AI chat.',
    );
  if (q === 'help') return help();
  if (q === 'capture screen' || q === 'screenshot') return capture();
  say(
    'Local tools handle timers, time, memory and app launches. Choose Codex or Ollama for open-ended questions.',
  );
}
function remove() {
  attachment = '';
  $('attach').hidden = true;
  resize();
  $('attach').querySelector('img').removeAttribute('src');
}
async function capture() {
  if (task) return notify('Stop the current task before capturing.');
  let stream;
  try {
    stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    const v = el('video');
    v.muted = true;
    v.srcObject = stream;
    await v.play();
    const c = el('canvas'),
      s = Math.min(1, 1440 / Math.max(v.videoWidth, v.videoHeight));
    c.width = Math.round(v.videoWidth * s);
    c.height = Math.round(v.videoHeight * s);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const image = c.toDataURL('image/jpeg', 0.81);
    if (!image.startsWith('data:image/jpeg')) throw Error();
    attachment = image;
    $('attach').hidden = false;
    resize();
    $('attach').querySelector('img').src = image;
    box.focus();
    notify('Captured one frame. Review before sending.');
  } catch {
    notify('Capture canceled or unavailable.');
  } finally {
    stream?.getTracks().forEach((track) => track.stop());
  }
}
function resize() {
  box.rows = Math.min(4, Math.max(1, box.value.split('\n').length));
  const web = !task && !attachment && command(box.value);
  const route = $('route');
  route.hidden = !web || !['visit', 'youtube-search', 'web-search', 'follow-search'].includes(web.kind);
  if (!route.hidden) {
    const target = web.kind === 'visit' ? siteHost(web.value)
      : searchEngine(web, lastEngine) === 'youtube-search' ? 'YouTube search' : 'Google search';
    route.textContent = target + (web.chrome || preferChrome ? ' · Chrome preferred' : ' · Default browser');
  }
  $('send').hidden = !box.value.trim() || !!task;
  $('mic').classList.toggle('small', !$('send').hidden);
}
function liveStatus() {
  return micTrack?.enabled ? 'Gemini Live · mic on' : 'Gemini Live · mic muted';
}
function muteMic() {
  if (!live || !micTrack) return;
  micTrack.enabled = !micTrack.enabled;
  energy(0);
  running(liveId ? $('state').textContent : liveStatus());
}
function running(message) {
  $('muteMic').hidden = !micTrack;
  $('muteMic').textContent = micTrack?.enabled ? 'Mute mic' : 'Unmute mic';
  $('active').classList.toggle('muted', !!micTrack && !micTrack.enabled);
  $('active').hidden = !message;
  $('state').textContent = message;
  const b = $('mic');
  b.title = message ? 'Stop' : 'Voice input';
  icon(b, message ? 'stop' : 'mic');
  b.classList.toggle('busy', !!message);
  $('sub').textContent =
    message ||
    {
      tools: 'Speak or type a command to get started.',
      codex: 'Ask Codex a question or give Aether a command.',
      ollama: 'Connected to ' + model,
    }[provider];
  energy(message ? 0.45 : 0);
  updateBar();
  resize();
}
function begin(label) {
  const ctrl = (task = new AbortController());
  running(label);
  return ctrl;
}
function stop() {
  lookup?.abort();
  const wasLive = live;
  task?.abort();
  task = null;
  relay?.abort();
  relay = null;
  live = false;
  micTrack = null;
  liveId = null;
  window.speechSynthesis?.cancel();
  running('');
  if (wasLive) request('stop').catch(() => {});
  if (modal.open) close();
}
async function submit() {
  const text = box.value.trim();
  if (!text || task || cloudPending) return;
  const cmd = !attachment && command(text);
  if (cmd) {
    box.value = '';
    resize();
    add(cmd.kind === 'type-text' ? 'Type dictated text' : text, true);
    return desktopCommand(cmd);
  }
  const img = attachment;
  const mode = !img && isLocalCommand(text) ? 'tools' : provider;
  if (mode === 'tools' && img) {
    providers();
    return;
  }
  if (mode === 'codex' || img) {
    cloudPending = true;
    const ok = await approval(
      mode === 'codex' ? 'Send to Codex?' : 'Use this capture?',
      mode === 'codex'
        ? 'This prompt and any image below go to your configured Codex service. Usage limits or charges may apply. Remove secrets first.'
        : 'The prompt and image below go to your Ollama server. Check its privacy settings first.',
      'Send to ' + titles[mode],
      text,
      img,
    );
    cloudPending = false;
    if (!ok) return;
  }
  box.value = '';
  remove();
  resize();
  add(text, true);
  if (mode === 'tools') return local(text).catch(() => notify('Local service disconnected.'));
  const ctrl = begin('Asking ' + titles[mode] + '…');
  try {
    const answer = await request(
      mode,
      { prompt: text, model, confirm: true, image: img ? img.split(',')[1] : undefined },
      ctrl.signal,
    );
    if (!ctrl.signal.aborted) say(answer.result);
  } catch (e) {
    if (!ctrl.signal.aborted) say(e.message);
  } finally {
    if (task === ctrl) stopTask();
  }
}
function stopTask() {
  task = null;
  running('');
}
function voiceInput() {
  if (task) return stop();
  if (status.gemini) return gemini();
  voiceMenu();
}
function voiceMenu() {
  if (task) return stop();
  panel('Voice input');
  row('mic', 'Windows dictation', 'One phrase · review the text before sending', async () => {
    if (!status.win) {
      panel('Windows dictation');
      note('Requires Windows and an installed speech recognition language pack.');
      return;
    }
    close();
    const ctrl = begin('Listening on Windows…');
    try {
      const r = await request('dictate', {}, ctrl.signal);
      if (!ctrl.signal.aborted) {
        box.value = r.result;
        box.focus();
        resize();
      }
    } catch (e) {
      if (!ctrl.signal.aborted) notify(e.message);
    } finally {
      if (task === ctrl) stopTask();
    }
  });
  row('wave', 'Gemini Live', 'Two-way audio · Google API usage may cost money', () => {
    close();
    gemini();
  });
}
async function voiceApp(p, ctrl) {
  if (modal.open)
    return request('answer', { id: p.id, result: 'Another dialog is open.' }, ctrl.signal);
  if (p.timer !== undefined) {
    if (p.timer) startTimer(p.timer);
    else cancelTimer();
    const result = p.timer ? 'Timer set for ' + p.timer + ' seconds.' : 'Timer cleared.';
    return request('answer', { id: p.id, result }, ctrl.signal);
  }
  liveId = p.id;
  const cmd = p.browse || (p.dictation
    ? { kind: 'type-text', value: p.dictation }
    : p.closeApp
      ? { kind: 'close-app', value: p.closeApp }
      : browserCommand('open ' + p.app) || { kind: 'open', value: p.app });
  const result = await desktopCommand(cmd, { ctrl, id: p.id });
  if (liveId !== p.id || ctrl.signal.aborted) return;
  liveId = null;
  await request('answer', { id: p.id, result }, ctrl.signal);
}
async function handoff(p, ctrl) {
  if (modal.open || !status.codex)
    return request('answer', { id: p.id, result: 'Codex unavailable.' }, ctrl.signal);
  liveId = p.id;
  const ok = await approval(
    'Ask Codex by voice?',
    'Send the following text to Codex? Its answer stays here unless you separately approve sharing it with Google. Usage may apply.',
    'Ask Codex',
    p.question,
  );
  if (liveId !== p.id || ctrl.signal.aborted) return;
  let result = 'The user declined or the request failed.';
  if (ok) {
    relay = new AbortController();
    running('Waiting for Codex…');
    try {
      const r = await request('codex', { prompt: p.question, confirm: true }, relay.signal);
      if (liveId !== p.id || ctrl.signal.aborted) return;
      add(r.result);
      const excerpt = r.result.slice(0, 12000);
      if (
        await approval(
          'Read the answer aloud?',
          'Send this answer to Google for Gemini Live to summarize.',
          'Share with Gemini',
          excerpt,
        )
      )
        result = excerpt;
      else result = 'The answer is visible locally. No answer shared.';
    } catch {
      if (liveId === p.id) notify('Codex unavailable.');
    }
  }
  if (liveId !== p.id || ctrl.signal.aborted) return;
  liveId = null;
  relay = null;
  running(liveStatus());
  await request('answer', { id: p.id, result }, ctrl.signal);
}
async function gemini() {
  if (task) return;
  if (!status.gemini) {
    panel('Set up Gemini Live');
    note(
      'Reopen Aether.exe and enter your key at startup, or run Voice.cmd from source. Enter your Google Gemini API key only in its hidden local prompt. Never paste it in chat or commit it to GitHub.',
    );
    note('Without a key you can still use Windows dictation and local commands.');
    return;
  }
  const useCodex = provider === 'codex';
  if (
    !(await approval(
      useCodex ? 'Gemini Live with Codex' : 'Start Gemini Live?',
      (useCodex ? 'Codex handles questions after review. You choose whether Google can read each answer aloud. ' : '') +
      'Audio streams to Google for up to 15 minutes or until Stop. Charges may apply. Nearby speech can open or close apps, type after 3 seconds, visit sites and search Google or YouTube. Missing app names go to Google. Avoid private details.',
      'Connect microphone',
    ))
  )
    return;
  window.speechSynthesis?.cancel();
  live = true;
  const ctrl = begin('Connecting to Gemini…');
  let user, assistant;
  function event(p) {
    if (ctrl.signal.aborted) return;
    if (p.ready) {
      micTrack = p.micTrack;
      running(liveStatus());
    }
    if (p.lost) {
      stop();
      notify('Audio connection lost.');
      return;
    }
    if (p.end || p.interrupt) {
      user = assistant = null;
    }
    if (p.user || p.reply) {
      const rec = p.user ? (user ??= add('', true)) : (assistant ??= add(''));
      rec.m.text += p.user || p.reply;
      rec.node.textContent = rec.m.text;
      showChat();
    }
    if (p.cancel && p.cancel === liveId) {
      relay?.abort();
      lookup?.abort();
      liveId = null;
      close();
      running(liveStatus());
    }
    if (p.timer !== undefined || p.browse || p.app || p.closeApp || p.dictation)
      voiceApp(p, ctrl).catch(() => {
        if (!ctrl.signal.aborted) {
          stop();
          notify('Voice command interrupted. Reconnect to try again.');
        }
      });
    if (p.question)
      handoff(p, ctrl).catch(() => {
        if (!ctrl.signal.aborted) {
          stop();
          notify('Voice handoff stopped. Check for credentials in the reply.');
        }
      });
  }
  try {
    await startLive({ request, signal: ctrl.signal, event, energy, useCodex });
  } catch (e) {
    if (!ctrl.signal.aborted) notify(e.message);
  } finally {
    if (task === ctrl) stop();
  }
}
// The floating control never makes its own provider calls. Approvals remain
// in the main window so names and paths are visible at their full length.
let barWindow, floating;
let nativeSession = null,
  barLoud = false;
function publishFlags() {
  const s = nativeSession;
  if (!s?.ready || s.busy) return;
  const flags = [!!task, modal.open, orb.motionOn, barLoud].map(Number).join('');
  if (flags === s.last) return;
  s.busy = true;
  s.last = flags;
  request('bar-state', { flags }, s.ctrl.signal)
    .then(() => {
      s.busy = false;
      if (nativeSession === s) publishFlags();
    })
    .catch(() => s.ctrl.abort());
}
function nativeCommand(event) {
  if (event.action === 'stop') {
    stop();
    return;
  }
  if (event.action !== 'app' || modal.open) jumpBack();
  if (modal.open || event.action === 'focus' || task) return;
  if (event.action === 'mic') voiceInput();
  if (event.action === 'app') launchFromBar(event.value);
}
function launchFromBar(value) {
  desktopCommand(command(value) || { kind: 'open', value: value.trim().replace(/[.?!]+$/, '') });
}
function controlFallback() {
  if (modal.open || task) {
    notify('The floating bar could not start. Try Ctrl+K for controls.');
    return;
  }
  panel('Control computer');
  note('The Windows bar could not start. You can still use these controls here.');
  const input = el('input');
  input.placeholder = 'Open Chrome or search YouTube for jazz';
  input.maxLength = 600;
  const run = () => {
    const v = input.value.trim();
    if (v) {
      close();
      launchFromBar(v);
    }
  };
  input.onkeydown = (e) => {
    if (e.key === 'Enter') run();
  };
  body.append(input);
  primary('Run command', run);
  row('mic', 'Voice input', 'Windows or Gemini Live', () => {
    close();
    voiceInput();
  });
  input.focus();
}
async function nativeControls() {
  if (nativeSession) {
    nativeSession.ctrl.abort();
    return;
  }
  if (pip && !pip.closed) pip.close();
  const s = (nativeSession = { ctrl: new AbortController(), ready: false });
  const signal = s.ctrl.signal;
  notify('Opening desktop controls…');
  updateBar();
  try {
    const response = await request('bar', { confirm: true }, signal, true);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let tail = '';
    while (!signal.aborted) {
      const { value, done } = await reader.read();
      if (done || signal.aborted) break;
      const lines = (tail + value).split('\n');
      tail = lines.pop();
      for (const line of lines) {
        const event = JSON.parse(line);
        if (event.action === 'ready') {
          s.ready = true;
          notify('Controls opened at the top right of your desktop.');
          updateBar();
        } else if (s.ready) nativeCommand(event);
      }
    }
  } catch {
    // Show one concise error on startup failure. Never retry with a large PiP.
  } finally {
    if (nativeSession === s) {
      nativeSession = null;
      if (!s.ready && !signal.aborted) controlFallback();
      if (s.ready && live) stop();
      updateBar();
    }
  }
}

function updateBar() {
  const hot = $('control');
  hot.classList.toggle('working', !!task);
  const present = !!(floating || nativeSession?.ready);
  hot.setAttribute('aria-pressed', String(present));
  publishFlags();
  hot.title = present
    ? 'Close floating controls'
    : nativeSession
      ? 'Opening controls…'
      : 'Float desktop controls';
  if (!floating) return;
  const { bar, input, mic, review } = floating;
  bar.classList.toggle('working', !!task);
  bar.classList.toggle('still', !orb.motionOn);
  review.hidden = !modal.open;
  input.hidden = modal.open;
  input.disabled = !!task;
  input.placeholder = task ? $('state').textContent : 'Control computer';
  const mode = task ? 'stop' : input.value.trim() && !modal.open ? 'up' : 'mic';
  mic.title = task ? 'Stop' : mode === 'up' ? 'Run local command' : 'Voice input';
  if (mic.dataset.mode !== mode) {
    mic.dataset.mode = mode;
    icon(mic, mode);
  }
}
const bars = Array.from({ length: 15 }, () => el('i'));
$('signal').append(...bars);
const levels = new Array(8).fill(0);
function energy(v) {
  orb.energy(v);
  if (!task) levels.fill(0);
  levels.pop();
  levels.unshift(Math.min(1, v));
  $('active').classList.toggle('listening', live);
  if (orb.motionOn && task) {
    bars.forEach((bar, i) => {
      const distance = Math.abs(i - 7);
      const height = 0.13 + levels[distance] * (0.87 - distance * 0.07);
      bar.style.transform = 'scaleY(' + height + ')';
    });
  }
  if (barLoud !== v > 0.21) {
    barLoud = v > 0.21;
    publishFlags();
  }
  floating?.bar.classList.toggle('loud', v > 0.21);
  $('control').classList.toggle('loud', v > 0.21);
}
function jumpBack() {
  window.focus();
  if (modal.open) modal.querySelector('button')?.focus();
  else box.focus();
}
async function floatControls() {
  if (status.nativeBar) return nativeControls();
  if (barWindow && !barWindow.closed) {
    barWindow.close();
    return;
  }
  if (!window.documentPictureInPicture) {
    notify('Floating controls need Document Picture-in-Picture. Opening the app picker here.');
    if (!task) launch();
    return;
  }
  try {
    if (pip && !pip.closed) pip.close();
    const w = await documentPictureInPicture.requestWindow({
      width: 248,
      height: 44,
      preferInitialWindowPlacement: true,
    });
    if (w.innerWidth > 480 || w.innerHeight > 180) {
      w.close();
      notify('Browser floating window too large. Use Ctrl+K for local controls.');
      return;
    }
    barWindow = w;
    const css = new w.CSSStyleSheet();
    css.replaceSync(Array.from(document.styleSheets[0].cssRules, (r) => r.cssText).join('\n'));
    w.document.adoptedStyleSheets = [css];
    w.document.title = 'Aether';
    w.document.body.className = 'float-body';
    const bar = el('form', null, 'control-bar');
    const input = el('input');
    input.setAttribute('aria-label', 'Control computer');
    input.maxLength = 140;
    input.autocomplete = 'off';
    input.spellcheck = false;
    const back = button('', jumpBack, 'return-main');
    back.title = 'Show Aether';
    back.setAttribute('aria-label', back.title);
    back.append($('control').querySelector('.meter').cloneNode(true));
    const mic = button('', () => bar.requestSubmit(), 'float-mic');
    const review = button('Review in Aether ↗', jumpBack, 'review');
    bar.append(back, input, review, mic);
    floating = { bar, input, mic, review };
    w.document.body.append(bar);
    bar.onsubmit = (e) => {
      e.preventDefault();
      if (task) {
        stop();
        return;
      }
      if (modal.open || !input.value.trim()) jumpBack();
      if (modal.open) return;
      const value = input.value.trim();
      input.value = '';
      updateBar();
      if (!value) {
        voiceInput();
        return;
      }
      // Explicit desktop commands use the local service.
      launchFromBar(value);
    };
    input.oninput = updateBar;
    w.document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') stop();
    });
    w.addEventListener(
      'pagehide',
      () => {
        if (w === barWindow) {
          floating = null;
          barWindow = null;
          if (live) stop();
          updateBar();
        }
      },
      { once: true },
    );
    updateBar();
    input.focus();
  } catch {
    notify('Unable to open floating controls in this browser.');
  }
}

async function compact() {
  nativeSession?.ctrl.abort();
  if (barWindow && !barWindow.closed) barWindow.close();
  if (pip && !pip.closed) {
    pip.close();
    return;
  }
  if (!window.documentPictureInPicture)
    return notify('Compact mode needs a browser with Document Picture-in-Picture.');
  try {
    pip = await documentPictureInPicture.requestWindow({ width: 410, height: 470 });
    const root = document.querySelector('main'),
      rail = document.querySelector('aside');
    const css = new pip.CSSStyleSheet();
    css.replaceSync(Array.from(document.styleSheets[0].cssRules, (r) => r.cssText).join('\n'));
    pip.document.adoptedStyleSheets = [css];
    pip.document.body.append(root, modal);
    const restore = button('Restore', () => pip.close());
    root.querySelector('.right').prepend(restore);
    pip.document.addEventListener('click', click);
    pip.document.addEventListener('keydown', keys);
    const back = button('Restore Aether', () => pip.close(), 'primary');
    rail.after(back);
    pip.addEventListener(
      'pagehide',
      () => {
        restore.remove();
        back.remove();
        rail.after(root);
        document.body.append(modal);
        orb.refresh();
      },
      { once: true },
    );
  } catch {
    notify('Compact mode is unavailable here.');
  }
}
const actions = {
  model: providers,
  tools,
  help,
  settings,
  new: fresh,
  home: () => {
    if (items.length) fresh();
    else box.focus();
  },
  history: sessionsMenu,
  sound,
  mini: compact,
  float: floatControls,
  screen: capture,
  remove,
  code,
  timer,
  cancelTimer,
  mic: voiceInput,
  muteMic,
  live: gemini,
  close,
  stop,
};
function click(event) {
  const a = event.target.closest('[data-act]')?.dataset.act;
  if (task && a &&
      !['stop', 'mic', 'muteMic', 'cancelTimer', 'close', 'new', 'sound', 'mini', 'float'].includes(a))
    return notify('Stop the active task first.');
  if (a && Object.hasOwn(actions, a)) actions[a]();
}
function keys(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    stop();
    return;
  }
  if (modal.open || task) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    tools();
  }
  if (e.code === 'Space' && !e.repeat && !e.target.closest('input,textarea,button')) {
    e.preventDefault();
    voiceInput();
  }
}
document.addEventListener('click', click);
document.addEventListener('keydown', keys);
modal.addEventListener('click', (e) => {
  if (e.target === modal) close();
});
box.oninput = resize;
box.onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    submit();
  }
};
$('compose').onsubmit = (e) => {
  e.preventDefault();
  submit();
};
window.addEventListener('pagehide', () => {
  nativeSession?.ctrl.abort();
  stop();
  if (status.desktop)
    fetch('/depart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: '{}',
      keepalive: true,
    }).catch(() => {});
});
window.speechSynthesis?.getVoices();
try {
  status = await request('status');
  if (status.codex && !modal.open && !task && !items.length && provider === 'tools') {
    setProvider('codex');
  }
  if (status.gemini) $('liveLabel').textContent = 'Gemini Live';
  setInterval(() => request('ping').catch(() => notify('Service stopped. Relaunch Aether.')), 45000);
} catch {
  notify('Launch Aether from Start.cmd or node server.mjs.');
}
