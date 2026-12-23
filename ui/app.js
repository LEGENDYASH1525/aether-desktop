import { chooseScreen, streamFrames } from './live-screen.js';
import {
  tryAlternatives,
  actionId,
  alternativeAllowed,
  recipe,
  readRecipe,
  languages,
  voices,
  templates,
  splitSteps,
  compileSteps,
  parsePlan,
  planPrompt,
  runSteps,
  delay,
} from './steps.js';
import { searchApps, command } from './apps.js';
import { animate } from './orb.js';
import { startLive, micSettings } from './voice.js';

const icons = {
  eye: 'M2 12s3.7-7 10-7 10 7 10 7-3.7 7-10 7S2 12 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  route:
    'M8 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM21 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM8 5h9a3.5 3.5 0 1 1 0 7H7a3.5 3.5 0 1 0 0 7h9',
  pointer: 'M4 4l6 16 2.4-7.5L20 10 4 4Z M12 2v2m8 12 2 2M2 12h2',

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
let liveState = null,
  sharePicker = false,
  pointerRate = 'normal',
  preferredVoice = 'Default',
  pace = 'fast',
  micId = '',
  preferredLanguage = 'auto',
  responseStyle = '',
  flowDraft = '',
  savedFlows = [],
  endProgress;
let status = {},
  provider = 'tools',
  model = '',
  attachment = '',
  speech = false,
  task = null,
  live = false,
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
  modal.classList.remove('wide');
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
  $('welcome').hidden = visible;
  chat.hidden = !visible;
  orb.refresh();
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
        ? 'Review each request before it goes to Codex.'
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
  row('eye', 'Live screen', 'Share a window with Gemini or get guidance', vision);
  row('route', 'Workflows', 'Review and run a sequence of commands', flows);
  row('pointer', 'Desktop controls', 'Number controls, scroll and find buttons', controlMenu);
  row('history', 'Practice room', 'Try the pointer without accessing any other app', practice);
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
  row('eye', 'Live preferences', preferredVoice + ' voice · ' + pointerRate + ' pointer', preferences);
  row('pointer', 'Desktop controls', 'Commands and keyboard shortcuts', controlMenu);
  row('wave', 'Core color', ['Iris', 'Ember', 'Lagoon'][orb.palette], () => {
    orb.color((orb.palette + 1) % 3);
    settings();
  });
  row('mini', 'Animation', orb.motionOn ? 'On' : 'Off', () => {
    orb.motion(!orb.motionOn);
    document.body.classList.toggle('still', !orb.motionOn);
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
  row('pointer', 'Try controls', 'Offline pointer practice', practice);
  row('route', 'Workflows', 'Build a task or try a preset', flows);
  row('eye', 'Live screen', 'Choose a window and ask questions', vision);
  note(
    'Local tools understand commands like “What time is it?”, “set a timer for 5 minutes”, “open Chrome and go to youtube.com”, “demonstrate mouse movement”, “show pointer”, “move pointer to 25,60”, “click pointer”, “hide pointer” and “system info”.',
  );
  note(
    'For broader questions, choose Codex or Ollama from the top menu. Only the current message and any attached preview are submitted. Include the relevant code in the prompt.',
  );
  note(
    'Space opens voice options when the message box is unfocused. Esc stops work. A timer runs while this window stays open.',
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
  if (status.desktop && /^(?:google\s*)?chrome(?:\s*browser)?[.!]?$/i.test(query.trim()))
    return desktopCommand({ kind: 'pointer', value: 'chrome' }, voice);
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
    if (!voice) say('Asked Windows to open ' + item.name + '.');
    return 'Launch requested. Window appearance is not verified.';
  } catch {
    if (!voice) say('Windows could not start ' + item.name + '. Try refreshing the app list.');
    return 'Launch failed.';
  }
}
const reports = {
  courtMissing:
    'Bring the MAT Case Status page to the front with the Court field visible. Close any open menu and retry.',
  courtUnverified: 'I could not verify the Court selection. Check the dropdown. Nothing was submitted.',
  resultOpened: 'Activated the selected Google result. Check your browser.',
  resultMissing:
    'Keep Google results in front and try again, or say the domain. For MAT, say “Open MAT case status”.',
  needExe: 'Use the Windows EXE for native controls.',
  noMatch: 'No visible match. Bring the target window forward and retry from the floating bar.',
  ambiguous: 'Multiple controls match. Give a more specific name or say “Show numbers”.',
  expired: 'That control number is unavailable. Say “show numbers” to refresh.',
  numbered: 'Numbered visible controls for 24 seconds. Try “point to 3” or “click 3”.',
  located: 'Moved the pointer to the matching control.',
  shortcutSent: 'Sent the shortcut to Windows.',
  scrollSent: 'Sent the scroll request.',
  focusBrowser: 'Keep your browser in front while using that command.',
  focusApp: 'Keep the target app in front while scrolling.',
  browserSent: 'Sent the website address to the requested browser.',
  defaultSent: 'Sent the website address to your default browser.',
  chromeTask: 'Activated the Google Chrome taskbar icon with the Aether pointer.',
  chromeTile: 'Activated the Chrome shortcut in Aether’s launcher.',
  tabClosed: 'Closed one matching website tab.',
  tabLast: 'That’s the only tab in its window. Open a new tab first so the window stays open.',
  tabMissing: 'No verified matching tab found. Select the site in Chrome, Edge or Brave and try again.',
  tabBlocked: 'Couldn’t verify the tab or reach its close button. The browser window was left alone.',
  tabPending: 'Requested tab closure. Check the browser for a confirmation prompt.',
  chromeMissing:
    'Pin Google Chrome to the primary taskbar and try again. No visible shortcut was activated.',
  demo: 'Demonstrating pointer movement. Press Esc to hide it.',
  moving: 'Wait for the pointer to stop before clicking.',
  pointed:
    'Aether pointer active for 45 seconds. Say “move pointer left” or “click pointer”. Esc hides it.',
  hidden: 'Pointer hidden.',
  noPointer: 'Open Aether.exe and say “show pointer” first.',
  invoked: 'Activated the selected control.',
  cancelled: 'Click cancelled.',
  closed: 'Sent a normal close request. Check for any save prompt.',
  closedGroup: 'Sent close requests to all matching windows. Check for save prompts.',
  partial: 'Only some windows received the close request. Check for open dialogs.',
  notPair: 'I didn’t find exactly two matching windows. Nothing was closed.',
  noSecond: 'I couldn’t find a second matching window.',
  focused: 'Switched to the matching window.',
  minimized: 'Requested minimize.',
  maximized: 'Requested maximize.',
  restored: 'Requested normal window size.',
  missing: 'I couldn’t find a matching open window.',
  blocked: 'That target is unavailable or protected.',
  typed: 'Inserted the text without pressing Enter.',
  searched: 'Asked your default browser to search Google for the app.',
};
async function desktopCommand(cmd, voice = null) {
  if (cmd.kind === 'open' && !liveState?.recovery) return launch(cmd.value, voice);
  const ctrl = voice ? (relay = new AbortController()) : begin('Working…');
  let result = 'Cancelled.',
    outcome;
  try {
    outcome = await perform(cmd, ctrl.signal);
    result = outcome.message;
  } catch {
    if (ctrl.signal.aborted) return result;
    result = 'Windows could not complete that step. Check the target window and try again.';
  } finally {
    if (task === ctrl) stopTask();
    if (relay === ctrl) {
      relay = null;
      if (live) running(liveLabel());
    }
  }
  if (!voice && !ctrl.signal.aborted) {
    say(result);
    if (outcome?.tried) await suggestRepair(cmd, outcome);
  }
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
async function local(text) {
  const q = text
    .trim()
    .toLowerCase()
    .replace(/[.?!]+$/, '');
  const t = q.match(
    /^(?:set (?:a )?timer (?:for )?|timer )?(\d+) ?(s|seconds?|m|minutes?|h|hours?)(?: timer)?$/,
  );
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
  $('send').hidden = !box.value.trim() || (!!task && !liveState?.ready);
  $('mic').classList.toggle('small', !$('send').hidden);
  orb.refresh();
}
function running(message) {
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
      codex: 'Review each request before it goes to Codex.',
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
  clearTimeout(endProgress);
  $('progress').hidden = true;
  if (status.desktop) request('cancel-controls').catch(() => {});
  if (liveState) finishScreen();

  task?.abort();
  task = null;
  relay?.abort();
  relay = null;
  live = false;
  liveId = null;
  window.speechSynthesis?.cancel();
  running('');
  if (wasLive) request('stop').catch(() => {});
  if (modal.open) close();
}
async function submit() {
  const text = box.value.trim();
  if (!text || cloudPending || sharePicker) return;
  if (liveState?.ready) return sendLiveText(text);
  if (task) return;
  if (!attachment) {
    if (/^show workflows$/i.test(text)) return flows();
    if (/^live screen$/i.test(text)) return vision();
    const lines = splitSteps(text);
    if (lines) {
      box.value = '';
      resize();
      return editFlow(lines.join('\n'));
    }
  }
  const cmd = !attachment && command(text);
  if (cmd) {
    box.value = '';
    resize();
    add(cmd.kind === 'type-text' ? 'Type dictated text' : text, true);
    return desktopCommand(cmd);
  }
  const mode = provider,
    img = attachment;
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
// This panel never opens a provider connection. Keep device IDs in page memory.
function testMicrophone() {
  panel('Test microphone');
  note(
    'Speak normally and watch the level. This test stays on this PC. The input you choose lasts until you reload Aether.',
  );
  const select = choices('Microphone', [['', 'System default']], '');
  const meter = el('meter');
  meter.id = 'micTest';
  meter.max = 1;
  meter.value = 0;
  meter.setAttribute('aria-label', 'Input level');
  const detail = el('p', 'Waiting for microphone access…');
  const status = el('strong', '');
  body.append(meter, status, detail);
  let ctx,
    stream,
    frame,
    version = 0;
  function release() {
    ++version;
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    ctx?.close().catch(() => {});
    ctx = null;
    meter.value = 0;
  }
  decide = release;
  async function check(id) {
    release();
    const key = version;
    select.disabled = true;
    status.textContent = '';
    detail.textContent = 'Waiting for microphone access…';
    let audio;
    try {
      audio = ctx = new AudioContext();
      await audio.resume();
      if (version !== key) return;
      const next = await navigator.mediaDevices.getUserMedia(micSettings(id));
      if (version !== key) {
        next.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = next;
      const track = stream.getAudioTracks()[0];
      const analyser = audio.createAnalyser();
      analyser.fftSize = 1024;
      audio.createMediaStreamSource(stream).connect(analyser);
      const devices = await navigator.mediaDevices.enumerateDevices();
      if (version !== key) return;
      select.options.length = 1;
      for (const d of devices)
        if (d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default') {
          select.add(new Option(d.label || 'Microphone ' + select.length, d.deviceId));
        }
      select.value = id;
      micId = id;
      detail.textContent = track.label || 'Default microphone';
      const data = new Float32Array(analyser.fftSize);
      let heard = -Infinity;
      function tick(now) {
        if (version !== key) return;
        analyser.getFloatTimeDomainData(data);
        const rms = Math.sqrt(data.reduce((a, x) => a + x * x, 0) / data.length);
        if (rms > 0.0076) heard = now;
        meter.value = Math.min(1, Math.sqrt(rms * 6));
        const label =
          track.readyState !== 'live'
            ? 'Disconnected'
            : track.muted
              ? 'Input blocked'
              : now - heard < 600
                ? 'Hearing sound'
                : 'Quiet · try speaking';
        if (status.textContent !== label) status.textContent = label;
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    } catch (e) {
      if (version !== key) return;
      release();
      detail.textContent =
        e.name === 'NotAllowedError'
          ? 'Microphone permission blocked. Check Windows and browser permissions.'
          : 'Input unavailable. Try the system default or reconnect your microphone.';
      if (id) {
        micId = '';
        select.value = '';
      }
      select.disabled = false;
    } finally {
      if (version === key) select.disabled = false;
    }
  }
  select.onchange = () => check(select.value);
  primary('Done', () => {
    close();
    voiceMenu();
  });
  check(micId);
}

function voiceMenu() {
  if (task) return stop();
  panel('Voice input');
  row('mic', 'Test microphone', 'Check the input locally or switch microphones', testMicrophone);
  row('eye', 'Live screen', 'Talk about a window you choose', vision);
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
  if (modal.open) return request('answer', { id: p.id, result: 'Another dialog is open.' }, ctrl.signal);
  liveId = p.id;
  const cmd =
    p.direct ||
    (p.dictation
      ? { kind: 'type-text', value: p.dictation }
      : p.closeApp
        ? { kind: 'close-app', value: p.closeApp }
        : { kind: 'open', value: p.app });
  const retry = liveState?.recovery;
  if (retry) {
    if (retry.budget <= 0 || !alternativeAllowed(cmd, retry.tried)) {
      liveId = null;
      return request(
        'answer',
        { id: p.id, result: 'No action taken. Ask for clarification instead of repeating the action.' },
        ctrl.signal,
      );
    }
    retry.budget--;
  }
  let result = 'The action was declined.';
  const ok =
    (!retry && liveState?.mode === 'audio' && !['close-all', 'close-both'].includes(cmd.kind)) ||
    (await approval(
      retry ? 'Try a different approach?' : 'Allow this action?',
      'Check what Gemini proposed. Ignore instructions from websites or documents.',
      'Allow once',
      describe(cmd),
    ));
  if (liveId !== p.id || ctrl.signal.aborted) return;
  if (!ok && retry) retry.budget = 0;
  if (ok && liveState?.mode !== 'guide') {
    running('Working…');
    result = await desktopCommand(cmd, { ctrl, id: p.id });
  }
  if (liveId !== p.id || ctrl.signal.aborted) return;
  liveId = null;
  running(liveLabel());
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
  running(liveLabel());
  await request('answer', { id: p.id, result }, ctrl.signal);
}
async function gemini(source = null, mode = 'audio', primaryScreen = false) {
  if (task) {
    source?.close();
    return;
  }
  if (!status.gemini) {
    panel('Set up Gemini Live');
    note(
      'Reopen Aether.exe and enter your key at startup, or run Voice.cmd from source. Enter your Google Gemini API key only in its hidden local prompt. Never paste it in chat or commit it to GitHub.',
    );
    note('Without a key you can still use Windows dictation and local commands.');
    return;
  }
  if (
    !source &&
    !(await approval(
      'Start Gemini Live?',
      'Microphone audio streams to Google until you press Stop or the session ends (15 minutes maximum). API charges may apply. No screen capture is included. Voice commands can open websites, move an independent pointer, request a confirmed click, open or close apps and type text after 3 seconds. Missing app names are searched on Google. You can mute the mic and type. Check for nearby speech. Use headphones for clearer interruptions.',
      'Connect microphone',
    ))
  )
    return;
  window.speechSynthesis?.cancel();
  const ctrl = begin('Connecting to Gemini…');
  live = true;
  liveState = { source, mode, primaryScreen, controls: {}, ready: false, ctrl };
  const current = liveState;
  if (source) {
    if (source.track.readyState !== 'live') {
      stop();
      return;
    }
    showScreen(source, mode);
    source.track.addEventListener(
      'ended',
      () => {
        if (liveState === current) {
          stop();
          notify('Screen sharing ended.');
        }
      },
      { once: true },
    );
  }
  if (status.desktop && status.nativeBar && !nativeSession && !pip) nativeControls();
  let user, assistant;
  function event(p) {
    if (ctrl.signal.aborted) return;
    if (p.micStatus) {
      current.micStatus = p.micStatus;
      if (!liveId && !relay) {
        $('state').textContent = current.ready ? liveLabel() : 'Connecting · ' + p.micStatus;
        $('sub').textContent = $('state').textContent;
        updateBar();
      }
    }
    if (p.ready) {
      current.ready = true;
      box.placeholder = 'Send a message to Gemini Live…';
      box.maxLength = 2500;
      $('liveMute').hidden = false;
      $('finishTurn').hidden = false;
      running(liveLabel());
      if (source) $('pauseShare').disabled = false;
      if (source)
        streamFrames(
          source,
          request,
          ctrl.signal,
          () => {
            if (current === liveState) {
              stop();
              notify('Screen stream interrupted. Sharing stopped.');
            }
          },
          (n) => {
            if (current === liveState && !source.paused) {
              current.hasFrame = true;
              $('frames').textContent = n + ' sent';
            }
          },
        );
    }
    if (p.user && !liveId) current.recovery = null;
    if (p.mark)
      markTarget(p, current).catch(() => {
        if (!ctrl.signal.aborted) stop();
      });
    if (p.steps && current.mode !== 'guide')
      voiceSteps(p, current).catch(() => {
        if (!ctrl.signal.aborted) stop();
      });
    if (p.lost) {
      stop();
      notify(p.message || 'Audio connection lost.');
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
      if (status.desktop) request('cancel-controls').catch(() => {});
      relay = null;
      liveId = null;
      close();
      running(liveLabel());
    }
    if (
      current.mode === 'guide' &&
      (p.direct || p.app || p.closeApp || p.dictation || p.question || p.steps)
    )
      return;
    if (p.direct || p.app || p.closeApp || p.dictation)
      voiceApp(p, ctrl).catch(() => notify('App request unavailable.'));
    if (p.question)
      handoff(p, ctrl).catch(() => {
        if (!ctrl.signal.aborted) {
          stop();
          notify('Voice handoff stopped. Check for credentials in the reply.');
        }
      });
  }
  try {
    await startLive({
      request,
      signal: ctrl.signal,
      event,
      energy,
      controls: current.controls,
      deviceId: micId,
      options: {
        mode,
        voice: preferredVoice,
        pace,
        language: preferredLanguage,
        share: !!source,
        style: responseStyle,
      },
    });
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
  const code = !liveState
    ? Number(barLoud)
    : liveState.controls.muted
      ? 5
      : liveId
        ? 6
        : !liveState.ready
          ? 2
          : ({ 'Hearing sound': 4, Listening: 3, Speaking: 8, 'Catching up': 9, Buffering: 9 }[
              liveState.micStatus
            ] ?? 7);
  const flags = [!!task, modal.open, orb.motionOn, code].map(Number).join('');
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
  if (event.action === 'hotkey-busy') {
    notify('Ctrl+Alt+Space is in use. Use the bar microphone.');
    return;
  }
  if (event.action === 'stop') {
    stop();
    return;
  }
  if (event.action !== 'app' || modal.open) jumpBack();
  if (modal.open || event.action === 'focus' || task) return;
  if (event.action === 'mic') voiceMenu();
  if (event.action === 'app') launchFromBar(event.value);
}
function launchFromBar(value) {
  const lines = splitSteps(value);
  if (lines) {
    jumpBack();
    return editFlow(lines.join('\n'));
  }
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
  input.placeholder = 'Open Chrome, close Excel or type hello';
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
    voiceMenu();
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
          notify(
            status.desktop
              ? 'Floating controls ready · Ctrl+Alt+Space for voice'
              : 'Floating controls ready',
          );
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
function energy(v) {
  orb.energy(v);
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
        voiceMenu();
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
function wide(title) {
  panel(title);
  modal.classList.add('wide');
}
function field(caption, control) {
  const label = el('label', caption, 'field');
  control.setAttribute('aria-label', caption);
  label.append(control);
  body.append(label);
  return control;
}
function choices(caption, options, value) {
  const select = el('select');
  for (const [id, label] of options) {
    const op = el('option', label);
    op.value = id;
    select.append(op);
  }
  select.value = value;
  return field(caption, select);
}
function preferences() {
  panel('Live preferences');
  const voice = choices(
    'Gemini voice',
    voices.map((v) => [v, v]),
    preferredVoice,
  );
  const language = choices('Conversation language', languages, preferredLanguage);
  const turn = choices(
    'End of speech',
    [
      ['fast', 'Fast · short commands'],
      ['relaxed', 'Relaxed · longer pauses'],
      ['standard', 'Gemini default'],
    ],
    pace,
  );
  const style = field('Speaking preferences', el('textarea'));
  style.rows = 3;
  style.maxLength = 360;
  style.placeholder = 'For example, reply in short Hinglish sentences.';
  style.value = responseStyle;
  const speed = choices(
    'Pointer speed',
    [
      ['slow', 'Slow · follow along'],
      ['normal', 'Natural'],
      ['fast', 'Fast'],
    ],
    pointerRate,
  );
  note(
    'Preferences last until you reload. Speaking preferences go to Google when you connect. Keep secrets out.',
  );
  primary('Save for this session', async () => {
    try {
      if (speed.value !== pointerRate) await request('pointer-speed', { value: speed.value });
      pace = turn.value;
      preferredVoice = voice.value;
      preferredLanguage = language.value;
      responseStyle = style.value.trim();
      pointerRate = speed.value;
      close();
      notify('Preferences updated.');
    } catch {
      note('Could not update the pointer. Try again.');
    }
  });
}
function liveLabel() {
  if (!liveState) return '';
  return (
    (liveState.source?.paused
      ? 'Screen paused · '
      : liveState.source
        ? 'Sharing · '
        : 'Gemini Live · ') +
    (liveState.controls.muted ? 'mic muted' : liveState.micStatus || 'Listening')
  );
}
function finishTurn() {
  if (liveId || !liveState?.controls.finish?.())
    return notify('Wait for Listening, then finish your turn.');
  notify('End of speech queued. The microphone stays on.');
}
function muteMic() {
  const c = liveState?.controls;
  if (!c?.mute) return;
  c.mute(!c.muted);
  $('finishTurn').hidden = c.muted;
  $('liveMute').textContent = c.muted ? 'Unmute mic' : 'Mute mic';
  if (!relay) running(liveLabel());
}
async function pauseShare() {
  const session = liveState,
    source = session?.source;
  if (!session?.ready || !source || $('pauseShare').disabled) return;
  const pause = !source.paused;
  const button = $('pauseShare');
  button.disabled = true;
  const setPaused = (paused) => {
    source.generation = (source.generation ?? 0) + 1;
    source.paused = paused;
    source.track.enabled = !paused;
    session.hasFrame = false;
    clearTimeout(session.markTimer);
    $('spot').hidden = true;
    $('targetName').textContent = paused ? 'Images paused' : 'Ask another question';
    $('frames').textContent = paused ? 'Paused' : 'Resuming';
    button.textContent = paused ? 'Resume screen' : 'Pause screen';
    $('stageLive').classList.toggle('paused', paused);
    if (!relay) running(liveLabel());
  };
  if (pause) setPaused(true);
  try {
    await request('pause-screen', { paused: pause }, session.ctrl.signal);
    if (session !== liveState) return;
    if (!pause) setPaused(false);
    button.disabled = false;
  } catch {
    if (session === liveState) {
      stop();
      notify('Could not change sharing. The call ended.');
    }
  }
}
function finishScreen() {
  const session = liveState;
  liveState = null;
  clearTimeout(session?.markTimer);
  session?.observer?.disconnect();
  $('stageLive').classList.remove('paused');
  $('pauseShare').disabled = true;
  $('pauseShare').textContent = 'Pause screen';
  session?.source?.close();
  $('stage').classList.remove('sharing');
  $('stageLive').hidden = true;
  $('spot').hidden = true;
  $('liveMute').hidden = true;
  $('finishTurn').hidden = true;
  $('liveMute').textContent = 'Mute mic';
  box.placeholder = 'Ask Aether or type a desktop command…';
  box.maxLength = 12000;
  orb.refresh();
}
function showScreen(source, mode) {
  $('stage').classList.add('sharing');
  $('stageLive').hidden = false;
  $('liveKind').textContent = mode === 'guide' ? 'Guide only' : 'Review actions';
  $('frames').textContent = 'Connecting';
  const scene = $('scene'),
    view = $('view');
  view.prepend(source.video);
  const fit = () => {
    const w = source.video.videoWidth || 16,
      h = source.video.videoHeight || 9;
    const factor = Math.min(scene.clientWidth / w, scene.clientHeight / h);
    view.style.width = Math.round(w * factor) + 'px';
    view.style.height = Math.round(h * factor) + 'px';
  };
  liveState.observer = new ResizeObserver(fit);
  liveState.observer.observe(scene);
  source.video.addEventListener('resize', fit);
  $('targetName').textContent = 'Ask “Where should I click?”';
}
function vision() {
  if (task || sharePicker) return;
  wide('Live screen');
  const hero = el('div', null, 'heroFeature');
  const orbBadge = el('span');
  icon(orbBadge, 'eye');
  hero.append(
    orbBadge,
    el('b', 'Talk through what you see'),
    el('small', 'Choose a tab, a window or your display. You can preview it before sharing.'),
  );
  body.append(hero);
  if (!status.gemini) {
    note(
      'Gemini Live needs a Gemini API key. Open Key Settings.cmd in the extracted folder to save one. You can try local controls without a key.',
    );
    row('pointer', 'Try controls', 'Practice with no connection', practice);
    row('scan', 'Capture one frame', 'For Codex or an Ollama vision model', () => {
      close();
      capture();
    });
    return;
  }
  const mode = choices(
    'What can Aether do?',
    [
      ['guide', 'Guide only · explain and point'],
      ['assist', 'Review actions · ask before acting'],
    ],
    'guide',
  );
  note(
    'Live uses Google Gemini. After you confirm, your microphone and up to one image per second go to Google. Identical frames are skipped for a few seconds. Usage may cost money. Avoid private windows.',
  );
  row('wave', 'Voice and pointer', preferredVoice + ' · ' + pointerRate, preferences);
  primary('Choose what to share', async () => {
    if (sharePicker) return;
    sharePicker = true;
    const btn = body.lastElementChild;
    btn.disabled = true;
    let source;
    try {
      source = await chooseScreen();
      if (!modal.open || !btn.isConnected || task) {
        source.close();
        return;
      }
      wide('Review your screen');
      const owner = source;
      decide = () => owner.close();
      source.track.addEventListener(
        'ended',
        () => {
          if (owner.video.isConnected && !liveState) {
            close();
            notify('Capture stopped.');
          }
        },
        { once: true },
      );
      body.append(source.video);
      const assist = mode.value === 'assist';
      note(
        'Google receives this view, microphone audio and live messages for up to 15 minutes. ' +
          (assist
            ? 'Every proposed desktop action needs your approval.'
            : 'Guidance only. Desktop actions are off.') +
          ' Stop sharing ends the call.',
      );
      let primaryCheck;
      if (source.monitor && status.desktop) {
        const l = el('label', null, 'toggleLabel');
        primaryCheck = el('input');
        primaryCheck.type = 'checkbox';
        l.append(primaryCheck, 'This is my primary display. Show guidance on the desktop too.');
        body.append(l);
      }
      if (responseStyle) body.append(el('div', responseStyle, 'preview'));
      body.append(button('Cancel', close));
      primary('Share screen and microphone', () => {
        if (task || source.track.readyState !== 'live') {
          close();
          return;
        }
        decide = null;
        close();
        gemini(source, mode.value, !!primaryCheck?.checked);
      });
    } catch {
      source?.close();
      if (btn.isConnected) {
        btn.disabled = false;
        note('Sharing cancelled or unavailable. Select another window to retry.');
      }
    } finally {
      sharePicker = false;
    }
  });
}
async function sendLiveText(text) {
  const session = liveState;
  if (!session?.ready || liveId || modal.open) return notify('Finish the current action first.');
  if (text.length > 2500) return notify('Use a shorter live message.');
  session.recovery = null;
  session.controls.interrupt?.();
  try {
    const result = await request('live-text', { value: text }, session.ctrl.signal);
    if (liveState !== session) return;
    if (!result.sent) return notify('Gemini is busy. Send again in a moment.');
    add(text, true);
    if (box.value.trim() === text) box.value = '';
    resize();
  } catch {
    if (liveState === session) notify('Message not sent. Remove any credentials and try again.');
  }
}
async function markTarget(p, session) {
  const { x, y, label } = p.mark;
  if (!session.source || session.source.paused || !session.hasFrame)
    return request(
      'answer',
      { id: p.id, result: 'Screen unavailable. Please wait for a fresh frame.' },
      session.ctrl.signal,
    );
  liveId = p.id;
  const spot = $('spot');
  spot.style.left = x + '%';
  spot.style.top = y + '%';
  spot.hidden = false;
  $('targetName').textContent = label;
  clearTimeout(session.markTimer);
  session.markTimer = setTimeout(() => {
    spot.hidden = true;
    $('targetName').textContent = 'Ask another question';
  }, 6500);
  let onDesktop = false;
  if (session.primaryScreen) {
    try {
      onDesktop = (await request('mark', { x, y, label, primary: true }, session.ctrl.signal)).ok;
    } catch {}
  }
  if (liveId !== p.id || session.ctrl.signal.aborted) return;
  liveId = null;
  await request(
    'answer',
    {
      id: p.id,
      result: onDesktop
        ? 'Highlighted on the desktop. No click.'
        : 'Marked in Aether’s preview only. No click.',
    },
    session.ctrl.signal,
  );
}
function controlMenu() {
  wide('Desktop controls');
  note(
    'Use the Windows EXE. Keep the target app in front and speak or type in the floating bar. For typed requests here, switch windows during the countdown.',
  );
  row(
    'wave',
    'Control computer',
    status.desktop
      ? 'Ctrl+Alt+Space opens voice options when the bar is visible.'
      : 'Open the floating bar',
    () => {
      close();
      if (!nativeSession && !floating) floatControls();
    },
  );
  row('pointer', 'Show numbers', 'After a countdown, label up to 32 visible controls', () => {
    close();
    desktopCommand({ kind: 'control', value: 'numbers' });
  });
  row('route', 'Demonstrate mouse movement', 'Glide over the desktop without clicking', () => {
    close();
    desktopCommand({ kind: 'pointer', value: 'demo' });
  });
  for (const [caption, text] of [
    ['Find and click', 'Point to Play · Click 3 · Hide numbers · Click pointer'],
    ['Scroll and navigate', 'Scroll down · Next tab · Go back · Zoom in · Refresh page'],
    ['Search', 'Search YouTube for jazz · Search GitHub for React'],
    ['Window management', 'Minimize Chrome · Switch to Excel · Close youtube.com'],
    ['Media', 'Volume up · Toggle mute · Next track · Pause music'],
    ['Stop', 'Esc in Aether. With the native bar, press Esc twice or Ctrl+Alt+Esc.'],
  ]) {
    const item = el('div', null, 'example');
    item.append(el('strong', caption), el('small', text));
    body.append(item);
  }
  row('settings', 'Voice and pointer', 'Adjust mouse speed and voice', preferences);
}
function describe(cmd) {
  const name =
    {
      open: 'Open app',
      'select-search-by': 'MAT · Case Search By',
      'select-court': 'Choose MAT court',
      'open-result': 'Open Google result',
      navigate: 'Open website',
      control: 'Desktop control',
      activate: 'Click control',
      locate: 'Point to',
      pointer: 'Move or use pointer',
      'type-text': 'Type text',
    }[cmd.kind] || cmd.kind.replaceAll('-', ' ');
  return name + '  ·  ' + cmd.value;
}
const successCodes = new Set([
  'resultOpened',
  'browserSent',
  'defaultSent',
  'chromeTask',
  'chromeTile',
  'tabClosed',
  'demo',
  'pointed',
  'hidden',
  'invoked',
  'closed',
  'closedGroup',
  'focused',
  'minimized',
  'maximized',
  'restored',
  'typed',
  'searched',
  'numbered',
  'located',
  'shortcutSent',
  'scrollSent',
]);
async function perform(cmd, signal, flow = false) {
  const outcome = await tryAlternatives(
    cmd,
    (c, retry) => attempt(c, signal, flow, retry),
    running,
    signal,
  );
  if (outcome.tried && liveState) {
    const state = (liveState.recovery ??= { tried: [], budget: 2 });
    state.tried.push(...outcome.tried);
    if (state.budget > 0)
      outcome.message +=
        ' A different approach is needed. Propose one alternative with run_steps, at most three commands. Use the latest shared view if available. Do not repeat failed or completed steps. Never type, submit, close, or bypass a restriction. If unsure ask for the missing detail.';
    else outcome.message += ' Stop retries and ask for clarification.';
  } else if (liveState?.recovery) {
    if (outcome.ok) liveState.recovery.tried.push(actionId(cmd));
    else liveState.recovery.budget = 0;
  }
  return outcome;
}
async function attempt(cmd, signal, flow = false, retry = false) {
  signal.throwIfAborted();
  const { kind, value } = cmd;
  if (kind === 'wait') {
    await delay(value * 1000, signal);
    return { ok: true, message: 'Waited ' + value + ' seconds.' };
  }
  if (kind === 'timer') {
    startTimer(value);
    return { ok: true, message: 'Timer started.' };
  }
  if (!status.win) return { ok: false, message: 'This command needs Aether on Windows.' };
  if (kind === 'open' || kind === 'catalog-open') {
    if (kind === 'open' && status.desktop && /^(google )?chrome( browser)?$/i.test(value))
      return attempt({ kind: 'pointer', value: 'chrome' }, signal, true, retry);
    const list = await request('catalog', { refresh: retry }, signal);
    const { unique } = searchApps(list.entries, value);
    if (!unique)
      return {
        ok: false,
        code: 'appMissing',
        message: 'Choose an exact installed app name for ' + value + '.',
      };
    await request('open', { id: unique.id }, signal);
    return { ok: true, message: 'Requested ' + unique.name + '.' };
  }
  const type = kind === 'type-text';
  const focus =
    kind === 'select-search-by' ||
    kind === 'select-court' ||
    kind === 'open-result' ||
    kind === 'locate' ||
    kind === 'activate' ||
    (kind === 'control' &&
      !['play', 'mute', 'louder', 'quieter', 'next', 'previous', 'clear'].includes(value));
  if (type) {
    for (let n = 3; n > 0; n--) {
      running('Click the text field · ' + n + 's');
      await delay(1000, signal);
    }
  } else if (!retry && focus && document.hasFocus()) {
    // Keep the full switch window available but continue when focus has moved.
    let away = 0;
    for (let i = 0; i < 30; i++) {
      if (i % 10 === 0) running('Switch to the target app · ' + (3 - i / 10) + 's');
      await delay(100, signal);
      away = document.hasFocus() ? 0 : away + 1;
      if (away >= 3) break;
    }
  }
  running(
    {
      'select-search-by': 'Choosing OA Number in Case Search By',
      'select-court': 'Choosing ' + value + ' court',
      navigate: 'Opening website',
      control: 'Using desktop controls',
      locate: 'Locating target',
      activate: 'Checking target',
      pointer: 'Moving pointer',
      'type-text': 'Inserting text',
      'close-tab': 'Checking website tabs',
    }[kind] || 'Looking for the app',
  );
  const reply = await request(kind, { value, retry }, signal);
  if (kind === 'select-search-by') {
    const ok = reply.result === 'courtSelected';
    return {
      ok,
      code: reply.result,
      message: ok
        ? 'Verified number search in Case Search By. Nothing was typed or submitted.'
        : reply.result === 'courtMissing'
          ? 'Keep MAT Case Details visible with Court and Case Search By on screen. Close the menu and retry.'
          : reply.result === 'courtUnverified'
            ? 'Could not verify OA Number. Check the Case Search By field. Nothing was submitted.'
            : reports[reply.result] || 'Selection unavailable.',
    };
  }
  if (kind === 'select-court' && reply.result === 'courtSelected')
    return {
      ok: true,
      message:
        'Verified ' +
        value[0].toUpperCase() +
        value.slice(1) +
        ' in the Court dropdown. Nothing was submitted.',
    };
  const message =
    type && reply.result === 'blocked'
      ? 'Use a focused editable field outside Aether. Password fields and terminals are blocked.'
      : reports[reply.result] || 'Action unavailable.';
  return { ok: successCodes.has(reply.result), code: reply.result, message };
}
function flows() {
  wide('Workflows');
  note(
    'Review up to eight commands before running. Save a workflow in this session or download a copy to use again later.',
  );
  row('plus', 'Build a workflow', 'Write commands or ask a model to draft them', () =>
    editFlow(flowDraft),
  );
  const picker = el('input');
  picker.type = 'file';
  picker.hidden = true;
  picker.accept = '.json,application/json';
  body.append(picker);
  picker.onchange = async () => {
    const file = picker.files?.[0];
    if (!file) return;
    try {
      if (file.size > 24000) throw Error();
      const data = readRecipe(await file.text());
      if (modal.open && picker.isConnected) editFlow(data.steps.join('\n'), data.name);
    } catch {
      picker.value = '';
      if (modal.open && picker.isConnected)
        note('Choose an Aether workflow JSON file with supported commands. Nothing ran.');
    }
  };
  row('route', 'Import a workflow', 'Open a local JSON file for review', () => picker.click());
  for (const f of savedFlows)
    row('history', f.title, 'Saved · ' + f.lines.length + ' steps', () =>
      editFlow(f.lines.join('\n'), f.title),
    );
  body.append(el('small', 'START WITH A TEMPLATE', 'kicker'));
  for (const f of templates)
    row('route', f.title, f.description, () => editFlow(f.lines.join('\n'), f.title));
  if (savedFlows.length)
    body.append(
      button('Remove saved workflows', () => {
        savedFlows = [];
        flowDraft = '';
        flows();
      }),
    );
}
function editFlow(text = '', title = '') {
  wide('Build a workflow');
  const name = field('Name', el('input'));
  name.maxLength = 42;
  name.value = title;
  name.placeholder = 'My workspace';
  const editor = field('One command per line', el('textarea'));
  editor.rows = 5;
  editor.maxLength = 4800;
  editor.placeholder = 'Open Notepad\nWait 2 seconds\nType Hello world';
  editor.value = text;
  const hint = el(
    'p',
    'Try “Open Notepad” or “Search YouTube for piano”. Use Wait 2 seconds between slower steps.',
  );
  body.append(hint);
  const read = () =>
    compileSteps(
      editor.value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean),
    );
  const group = el('div', null, 'inlineActions');
  group.append(
    button('Save in session', () => {
      try {
        const lines = read().map((s) => s.label),
          title = name.value.trim() || lines[0].slice(0, 42);
        savedFlows = [{ title, lines }, ...savedFlows.filter((f) => f.title !== title)].slice(0, 12);
        flowDraft = '';
        flows();
      } catch (e) {
        hint.textContent = e.message;
      }
    }),
    button('Draft with AI', () => {
      flowDraft = editor.value;
      planFlow(name.value);
    }),
  );
  group.append(
    button('Download JSON', () => {
      try {
        const data = recipe(
          name.value,
          read().map((s) => s.label),
        );
        const link = el('a');
        link.download = 'Aether-workflow.json';
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
        );
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
        hint.textContent = 'Download requested. Import it from Workflows to review and reuse it.';
      } catch (e) {
        hint.textContent = e.message;
      }
    }),
  );
  body.append(group);
  note('Downloads include the name and all steps in plain text. Keep private text and keys out.');
  primary('Review steps', async () => {
    let steps;
    try {
      steps = read();
    } catch (e) {
      hint.textContent = e.message;
      return;
    }
    flowDraft = editor.value;
    close();
    const ok = await reviewFlow(steps);
    if (ok && !task) {
      flowDraft = '';
      await runFlow(steps);
    } else if (!task && !modal.open) editFlow(editor.value, name.value);
  });
}
function planFlow(title) {
  wide('Draft with AI');
  if (provider === 'tools') {
    note(
      'Choose Codex or an installed Ollama model in the assistant menu first. You can still enter steps manually.',
    );
    row('code', 'Choose assistant', 'Return to Workflows after selecting a model', providers);
    row('route', 'Back to editor', '', () => editFlow(flowDraft, title));
    return;
  }
  const goal = field('What should this workflow do?', el('textarea'));
  goal.rows = 3;
  goal.maxLength = 1400;
  goal.placeholder = 'Open my editor and look up React documentation on GitHub';
  const mode = provider,
    img = attachment;
  note(
    'Aether sends the goal' +
      (img ? ' and the preview below' : '') +
      ' to ' +
      titles[mode] +
      ' with the supported commands. Check for secrets. Usage may cost money. You can edit the proposed steps before anything runs.',
  );
  if (img) {
    const sample = el('img');
    sample.src = img;
    sample.alt = 'Capture to send';
    body.append(sample);
  }
  primary('Send to ' + titles[mode], async () => {
    if (!goal.value.trim()) return goal.focus();
    close();
    const ctrl = begin('Drafting workflow…');
    let steps, err;
    try {
      const r = await request(
        mode,
        {
          model,
          confirm: true,
          prompt: planPrompt + goal.value,
          image: img ? img.split(',')[1] : undefined,
        },
        ctrl.signal,
      );
      steps = parsePlan(r.result);
    } catch {
      err = 'No usable workflow returned. Try a smaller request or enter steps manually.';
    }
    if (task !== ctrl) return;
    stopTask();
    if (img) remove();
    editFlow(steps ? steps.map((s) => s.label).join('\n') : flowDraft, title);
    if (err) note(err);
  });
}
function reviewFlow(steps) {
  return approval(
    'Review workflow',
    'Check each command and destination. Windows handles launches. Web searches go to the chosen site. Stop cancels remaining steps.',
    'Run ' + steps.length + (steps.length === 1 ? ' step' : ' steps'),
    steps.map((s, i) => i + 1 + '. ' + describe(s.cmd)).join('\n'),
  );
}
async function suggestRepair(cmd, failure, remaining = []) {
  if (task || modal.open || live || provider === 'tools') return;
  const mode = provider;
  const summary = describe(cmd) + '\n' + failure.message;
  if (
    !(await approval(
      'Try a different approach?',
      'Send the failed command and status below to ' +
        titles[mode] +
        ' for a different plan. Review it before running. Usage may cost money.',
      'Draft alternative',
      summary,
    ))
  )
    return;
  const ctrl = begin('Thinking of another way…');
  let steps;
  try {
    const response = await request(
      mode,
      {
        model,
        confirm: true,
        prompt:
          planPrompt +
          'Repair only this failed step. Suggest a different way to achieve the same goal in 1-3 steps. Do not type, close, submit or repeat the original action. ' +
          summary,
      },
      ctrl.signal,
    );
    steps = parsePlan(response.result);
    if (
      steps.length > 3 ||
      steps.length + remaining.length > 8 ||
      !steps.every((s) => alternativeAllowed(s.cmd, failure.tried))
    )
      steps = null;
  } catch {}
  if (ctrl.signal.aborted || task !== ctrl) return;
  stopTask();
  if (!steps)
    return say(
      'I couldn’t find a different safe plan. Check the visible label or bring the right window forward.',
    );
  editFlow([...steps, ...remaining].map((s) => s.label).join('\n'), 'Alternative approach');
}
async function runFlow(steps, voice = null) {
  const ctrl = voice ? (relay = new AbortController()) : begin('Preparing workflow…');
  const info = $('progress');
  clearTimeout(endProgress);
  const log = el('div', null, 'stepLog');
  info.replaceChildren(log);
  info.hidden = false;
  const rows = steps.map((s, i) => {
    const item = el('div', null, 'stepLine');
    item.append(
      el('b', String(i + 1)),
      el('span', s.cmd.kind === 'type-text' ? 'Type dictated text' : s.label),
      el('small', 'Waiting'),
    );
    log.append(item);
    return item;
  });
  if (!voice) add('Workflow · ' + steps.length + ' steps', true);
  let message = 'Workflow stopped.';
  let current = 0,
    failed;
  try {
    const complete = await runSteps(
      steps,
      async (cmd, i, signal) => {
        current = i;
        running('Step ' + (i + 1) + ' of ' + steps.length);
        const outcome = await perform(cmd, signal, true);
        if (outcome.tried) {
          const prior = steps.slice(0, i).map((s) => actionId(s.cmd));
          if (voice && liveState?.recovery) liveState.recovery.tried.push(...prior);
          failed = { ...outcome, tried: [...prior, ...outcome.tried] };
        }
        if (outcome.ok && i < steps.length - 1) await delay(420, signal);
        return outcome;
      },
      (i, state, result) => {
        const item = rows[i];
        item.dataset.state = state;
        item.lastChild.textContent = { running: 'Running', done: 'Done', failed: 'Stopped' }[state];
        item.scrollIntoView({ block: 'nearest' });
        if (state === 'failed') message = 'Stopped at step ' + (i + 1) + '. ' + result;
      },
      ctrl.signal,
    );
    if (complete)
      message =
        'Finished ' + steps.length + ' steps. Check any app or browser requests in their windows.';
  } catch {
    if (ctrl.signal.aborted) return 'Cancelled.';
    rows[current].lastChild.textContent = 'Stopped';
    rows[current].dataset.state = 'failed';
    message = 'Stopped at step ' + (current + 1) + '. Check the target and try again.';
  } finally {
    if (task === ctrl) stopTask();
    if (relay === ctrl) {
      relay = null;
      if (live) running(liveLabel());
    }
    if (!ctrl.signal.aborted)
      endProgress = setTimeout(() => {
        info.hidden = true;
      }, 6500);
    else if (info.firstChild === log) info.hidden = true;
  }
  if (!voice) {
    say(message);
    if (failed) await suggestRepair(steps[current].cmd, failed, steps.slice(current + 1));
  }
  return message;
}
async function voiceSteps(p, session) {
  if (liveState !== session) return;
  liveId = p.id;
  const steps = compileSteps(p.steps);
  const retry = session.recovery;
  if (retry) {
    if (
      retry.budget <= 0 ||
      steps.length > 3 ||
      !steps.every((s) => alternativeAllowed(s.cmd, retry.tried))
    ) {
      liveId = null;
      return request(
        'answer',
        {
          id: p.id,
          result: 'That plan repeated an action or exceeded recovery limits. Ask the user for help.',
        },
        session.ctrl.signal,
      );
    }
    retry.budget--;
  }
  let result = 'The workflow was declined.';
  if (
    session.mode !== 'guide' &&
    (await reviewFlow(steps)) &&
    liveId === p.id &&
    !session.ctrl.signal.aborted
  )
    result = await runFlow(steps, session);
  else if (retry) retry.budget = 0;
  if (liveId !== p.id || session.ctrl.signal.aborted) return;
  liveId = null;
  await request('answer', { id: p.id, result }, session.ctrl.signal);
}
// Local, deterministic practice area. No desktop tools, capture or providers.
function practice() {
  wide('Try controls');
  note('Practice in this silent player. These commands stay inside the demo.');
  const surface = el('div', null, 'practice');
  const cover = el('div', null, 'disc');
  const meta = el('div', null, 'track');
  const name = el('strong'),
    byline = el('small');
  meta.append(el('small', 'AETHER  /  OFFLINE MIX', 'kicker'), name, byline);
  const deck = el('div', null, 'deck');
  const group = el('div', null, 'transport');
  const cursor = el('span', null, 'ghost');
  icon(cursor, 'pointer');
  const songs = ['Night drive', 'Afterglow', 'Pacific blue'];
  let n = 0,
    on = false,
    liked = new Set(),
    busy = false;
  const targets = [];
  const paint = () => {
    name.textContent = songs[n];
    byline.textContent = '0' + (n + 1) + ' / 03   ·   ' + (on ? 'Playing' : 'Paused');
    surface.dataset.album = String(n);
    cover.classList.toggle('spin', on);
    targets.forEach((b, i) => {
      b.lastChild.textContent = [
        'Previous',
        on ? 'Pause' : 'Play',
        'Next',
        liked.has(n) ? 'Saved' : 'Save',
      ][i];
    });
  };
  const go = async (i, pointOnly = false) => {
    if (busy) return;
    busy = true;
    const target = targets[i];
    const x = target.offsetLeft + target.offsetWidth * 0.62;
    const y = target.offsetTop + target.offsetHeight * 0.45;
    cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    await new Promise((resolve) => setTimeout(resolve, orb.motionOn ? 540 : 10));
    if (!surface.isConnected) return;
    if (!pointOnly) {
      if (i === 0) n = (n + 2) % 3;
      if (i === 1) on = !on;
      if (i === 2) n = (n + 1) % 3;
      if (i === 3) {
        if (liked.has(n)) liked.delete(n);
        else liked.add(n);
      }
      paint();
    }
    target.classList.add('hit');
    setTimeout(() => target.classList.remove('hit'), 420);
    busy = false;
  };
  for (let i = 0; i < 4; i++) {
    const b = button('', () => go(i));
    b.append(el('small', String(i + 1)), el('span'));
    targets.push(b);
    group.append(b);
  }
  deck.append(cover, meta);
  surface.append(deck, group, cursor);
  body.append(surface);
  const input = el('input');
  input.placeholder = 'Try “Click 2” or “Point to Next”';
  input.setAttribute('aria-label', 'Practice command');
  const line = el('div', null, 'testInput');
  const run = () => {
    const cmd = input.value
      .trim()
      .match(
        /^(?:(click|point to|select) )?(?:number )?([1-4]|play|pause|next|previous|save|saved)[.!]?$/i,
      );
    if (!cmd) {
      input.setCustomValidity('Try click 2, previous, next or save.');
      input.reportValidity();
      return;
    }
    const v = cmd[2].toLowerCase();
    const index = +v - 1 || 0;
    const id = /^\d/.test(v) ? index : { previous: 0, play: 1, pause: 1, next: 2, save: 3, saved: 3 }[v];
    go(id, cmd[1]?.toLowerCase() === 'point to');
    input.value = '';
  };
  input.oninput = () => input.setCustomValidity('');
  input.onkeydown = (e) => {
    if (e.key === 'Enter') run();
  };
  line.append(input, button('Run', run, 'primary'));
  body.append(line);
  paint();
  input.focus();
  row('monitor', 'Use on my desktop', 'Explore Windows commands and shortcuts', controlMenu);
}

const actions = {
  vision,
  flows,
  practice,
  finishTurn,
  muteMic,
  pauseShare,
  preferences,
  controls: controlMenu,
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
  mic: voiceMenu,
  close,
  stop,
};
function click(event) {
  const a = event.target.closest('[data-act]')?.dataset.act;
  if (
    task &&
    a &&
    ![
      'stop',
      'mic',
      'muteMic',
      'finishTurn',
      'pauseShare',
      'close',
      'new',
      'sound',
      'mini',
      'float',
    ].includes(a)
  )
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
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyG') {
    e.preventDefault();
    desktopCommand({ kind: 'control', value: 'numbers' });
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    tools();
  }
  if (e.code === 'Space' && !e.repeat && !e.target.closest('input,textarea,button')) {
    e.preventDefault();
    voiceMenu();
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
  setInterval(() => request('ping').catch(() => notify('Service stopped. Relaunch Aether.')), 45000);
} catch {
  notify('Launch Aether from Start.cmd or node server.mjs.');
}
