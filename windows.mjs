// Only the backend resolves a launch target. Neither model output nor HTTP input
// is a filename, a command line or a shell argument.
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { win32 as path } from 'node:path';
import { childEnv, runProcess } from './providers.mjs';

const root = process.env.SystemRoot || 'C:\\Windows';
const system = path.join(root, 'System32');
const ps = path.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const prefix = "$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ";
const scan =
  prefix +
  `
 $entries = @(Get-StartApps | Select-Object Name,AppID)
 ConvertTo-Json -Compress -InputObject $entries
`;
const pick =
  prefix +
  `
 Add-Type -AssemblyName System.Windows.Forms
 $dialog=New-Object System.Windows.Forms.OpenFileDialog
 $dialog.Title='Choose a trusted application for this Aether session'
 $dialog.Filter='Windows programs or Java launchers (*.exe;*.jar)|*.exe;*.jar'
 $dialog.CheckFileExists=$true
 $dialog.Multiselect=$false
 try {
   if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
     $dialog.FileName
   } else { 'CANCEL' }
 } finally { $dialog.Dispose() }
`;
const powershell = (script, signal, timeout) =>
  runProcess(
    ps,
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
    '',
    system,
    signal,
    timeout,
  );
const localPath = (s) => typeof s === 'string' && /^[a-z]:\\[^:"*?<>|\x00-\x1f]+$/i.test(s);
const safeLabel = (s) =>
  typeof s === 'string' &&
  s.length > 0 &&
  s.length <= 512 &&
  !/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/u.test(s);
export function startEntry(row) {
  if (!safeLabel(row?.Name) || !safeLabel(row?.AppID) || /["/]/.test(row.AppID)) return;
  return { name: row.Name, kind: 'Windows Start', target: row.AppID };
}
export function fileEntry(file) {
  if (!localPath(file) || !safeLabel(file) || !/\.(exe|jar)$/i.test(file)) return;
  const base = path.parse(file).name;
  return {
    name: /^sklauncher(?:[-_ .]?\d.*)?$/i.test(base) ? 'SKlauncher' : base,
    kind: /\.jar$/i.test(file) ? 'Java archive' : 'Local program',
    target: file,
  };
}

export function launchSpec(entry) {
  const explorer = path.join(root, 'explorer.exe');
  if (entry.kind === 'Windows Start') {
    return { exe: explorer, args: ['shell:AppsFolder\\' + entry.target], cwd: system };
  }
  if (entry.kind === 'Java archive') {
    // Use the OS file association. A Java runtime must be associated with .jar.
    return { exe: explorer, args: [entry.target], cwd: system };
  }
  return { exe: entry.target, args: [], cwd: path.dirname(entry.target) };
}

function fallbackApps() {
  const result = [];
  function installed(name, ...files) {
    const target = files.find((f) => localPath(f) && existsSync(f));
    if (target) result.push({ ...fileEntry(target), name });
  }
  for (const [name, file] of [
    ['Calculator', 'calc.exe'],
    ['Notepad', 'notepad.exe'],
    ['Paint', 'mspaint.exe'],
  ])
    installed(name, path.join(system, file));
  const dirs = [
    process.env.ProgramW6432,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
    process.env.LOCALAPPDATA,
  ].filter(Boolean);
  installed(
    'Google Chrome',
    ...dirs.map((d) => path.join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')),
  );
  installed(
    'Excel',
    ...dirs.flatMap((d) =>
      ['root\\Office16', 'Office16', 'Office15'].map((folder) =>
        path.join(d, 'Microsoft Office', folder, 'EXCEL.EXE'),
      ),
    ),
  );
  return result;
}

export class AppCatalog {
  #targets = new Map();
  #manual = [];
  #entries = null;
  #failed = false;
  #picking = false;
  #loading = null;
  #register(entry) {
    const id = randomUUID();
    this.#targets.set(id, entry);
    return { id, name: entry.name, kind: entry.kind, detail: entry.target };
  }
  async list(signal, refresh = false) {
    if (this.#loading) {
      try {
        await this.#loading;
      } catch {
        signal.throwIfAborted();
      }
      signal.throwIfAborted();
      if (this.#entries && !refresh)
        return { entries: [...this.#manual, ...this.#entries], limited: this.#failed };
      if (this.#loading) return this.list(signal, refresh);
    }
    const load = this.#scan(signal, refresh);
    this.#loading = load;
    try {
      return await load;
    } finally {
      if (this.#loading === load) this.#loading = null;
    }
  }
  async #scan(signal, refresh) {
    if (process.platform !== 'win32') throw Error('Windows only');
    if (!this.#entries || refresh) {
      let found = [];
      try {
        const rows = JSON.parse(await powershell(scan, signal, 20000));
        found = rows.map(startEntry).filter(Boolean);
        this.#failed = !found.length;
      } catch {
        signal.throwIfAborted();
        this.#failed = true;
      }
      for (const extra of fallbackApps()) {
        if (!found.some((a) => a.name.toLowerCase() === extra.name.toLowerCase())) found.push(extra);
      }
      for (const old of this.#entries || []) this.#targets.delete(old.id);
      this.#entries = found.map((e) => this.#register(e));
    }
    return { entries: [...this.#manual, ...this.#entries], limited: this.#failed };
  }
  async choose(signal) {
    if (process.platform !== 'win32' || this.#picking) throw Error('Unavailable');
    this.#picking = true;
    try {
      const path = await powershell(pick, signal, 120000);
      if (path === 'CANCEL') return null;
      const entry = fileEntry(path);
      if (!entry || !statSync(path).isFile()) throw Error('Invalid file');
      let item = this.#manual.find((x) => x.detail === path);
      if (!item) {
        item = this.#register(entry);
        this.#manual.push(item);
      }
      return item;
    } finally {
      this.#picking = false;
    }
  }
  has(id) {
    return this.#targets.has(id);
  }
  async open(id) {
    if (!this.has(id) || process.platform !== 'win32') throw Error('Unknown application');
    const { exe, args, cwd } = launchSpec(this.#targets.get(id));
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, {
        cwd,
        env: childEnv(),
        detached: true,
        stdio: 'ignore',
        shell: false,
      });
      child.once('error', reject);
      child.once('spawn', () => {
        child.unref();
        resolve({ ok: true });
      });
    });
  }
}
