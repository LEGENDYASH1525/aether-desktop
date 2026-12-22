import { siteHost } from './ui/apps.js';
import { chromePath } from './windows.mjs';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { runProcess, childEnv } from './providers.mjs';

const root = process.env.SystemRoot || 'C:\\Windows';
const system = join(root, 'System32');
const ps = join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
export function validName(s) {
  return (
    typeof s === 'string' &&
    s.trim().length > 0 &&
    s.length <= 100 &&
    /^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._+&()'-]*$/u.test(s) &&
    !/\b(?:password|token|secret|api key|otp)\b/i.test(s) &&
    !/[A-Za-z0-9_-]{28,}/.test(s)
  );
}
export function validText(s) {
  return (
    typeof s === 'string' &&
    s.length <= 600 &&
    !!s.trim() &&
    !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(s)
  );
}
export function searchURL(name) {
  if (!validName(name)) throw Error('Invalid search name');
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', name.trim());
  return url.href;
}
export function browserURL(action, value) {
  if (action === 'search') return searchURL(value);
  if (action === 'visit') {
    const host = siteHost(value);
    if (!host) throw Error('Unknown site');
    return 'https://' + host + '/';
  }
  if (
    !['web-search', 'youtube-search'].includes(action) ||
    !validText(value) || value.length > 240 ||
    /\b(?:password|passcode|token|secret|api[ _-]?key|otp)\b|[a-z0-9_-]{28,}|[@\\]|:\/\//i.test(value)
  ) throw Error('Use a short public search phrase');
  const base = action === 'youtube-search'
    ? 'https://www.youtube.com/results?search_query='
    : 'https://www.google.com/search?q=';
  return base + encodeURIComponent(value.trim());
}

function browse(url, chrome) {
  const exe = chrome ? chromePath() : null;
  return new Promise((resolve, reject) => {
    const child = spawn(exe || join(root, 'explorer.exe'), [url], {
      env: childEnv(),
      cwd: system,
      detached: true,
      stdio: 'ignore',
      shell: false,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(exe ? 'chrome' : 'default');
    });
  });
}

// Only fixed scripts reach PowerShell. Payloads travel through stdin as UTF-8 data.
const base = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$value=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
`;
export const closeScript =
  base +
  String.raw`
function NormalizeName([string]$s){
  $v=$s.ToLowerInvariant() -replace '[^\p{L}\p{N}]',''
  switch -Regex ($v){
    '^(googlechrome|chrome|chromebrowser|googlechromebrowser)$' {return 'chrome'}
    '^(edge|microsoftedge|msedge|edgebrowser)$' {return 'msedge'}
    '^(bravebrowser|brave)$' {return 'brave'}
    '^(msword|microsoftword|word|winword)$' {return 'winword'}
    '^(msexcel|microsoftexcel|excel)$' {return 'excel'}
    '^(microsoftpowerpoint|powerpoint|powerpnt)$' {return 'powerpnt'}
    '^(visualstudiocode|code|vscode)$' {return 'code'}
    '^(calculatorapp|calc|calculator)$' {return 'calculator'}
    '^(mspaint|paint)$' {return 'mspaint'}
    default {return $v}
  }
}
$target=NormalizeName $value
if(!$target -or $target -in @('explorer','shellexperiencehost','dwm','winlogon','system','lsass','csrss','aethercontrols')){'blocked';return}
$wins=[System.Windows.Automation.AutomationElement]::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
$found=@()
foreach($element in $wins){
  try{
    $title=$element.Current.Name
    if(!$title -or $title -match '^Aether( Desktop| controls| ·|$)'){continue}
    $proc=Get-Process -Id $element.Current.ProcessId -ErrorAction Stop
    $name=NormalizeName $proc.ProcessName
    if($name -in @('explorer','shellexperiencehost','dwm','winlogon','system','lsass','csrss')){continue}
    $match=$name -eq $target
    if(!$match -and ($name -in @('java','javaw','applicationframehost','sklauncher') -or $name -like 'sklauncher*')){
      $match=($target -eq 'sklauncher' -and $title -match '^SK\s*launcher\b') -or (NormalizeName $title) -eq $target
    }
    if(!$match){continue}
    $pattern=$element.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern)
    $found+=@{pattern=$pattern;pid=$proc.Id}
  }catch{continue}
}
if($found.Count -eq 0){'missing';return}
if($found.Count -gt 1){'multiple';return}
$found[0].pattern.Close()
'closed'
`;
export const typeScript =
  base +
  String.raw`
if([IntPtr]::Size -ne 8){'blocked';return}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class AetherText {
  [StructLayout(LayoutKind.Explicit,Size=40)]
  public struct Input {
    [FieldOffset(0)] public int type;
    [FieldOffset(10)] public ushort scan;
    [FieldOffset(12)] public uint flags;
  }
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);
  [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
  [DllImport("user32.dll")] static extern uint SendInput(uint n,Input[] events,int size);
  public static bool Write(IntPtr hwnd,int pid,string text){
    uint owner;
    GetWindowThreadProcessId(hwnd,out owner);
    if(owner!=pid || hwnd==IntPtr.Zero) return false;
    foreach(int k in new int[]{16,17,18,91,92}) if(GetAsyncKeyState(k)<0) return false;
    Input[] a=new Input[text.Length*2];
    for(int i=0;i<text.Length;i++){
      if(char.IsControl(text[i]))return false;
      a[2*i]=new Input{type=1,scan=text[i],flags=4};
      a[2*i+1]=new Input{type=1,scan=text[i],flags=6};
    }
    return GetForegroundWindow()==hwnd && SendInput((uint)a.Length,a,40)==a.Length;
  }
}
'@
$hwnd=[AetherText]::GetForegroundWindow()
$field=[System.Windows.Automation.AutomationElement]::FocusedElement
if(!$field -or $field.Current.IsPassword -or !$field.Current.IsKeyboardFocusable -or !$field.Current.HasKeyboardFocus){'blocked';return}
if($field.Current.ControlType.ProgrammaticName -notin @('ControlType.Edit','ControlType.Document')){'blocked';return}
$proc=Get-Process -Id $field.Current.ProcessId
if($proc.ProcessName -match '^(cmd|powershell|pwsh|conhost|WindowsTerminal|mintty|OpenConsole|wsl|bash|wezterm-gui|alacritty|kitty|Aether)$' -or $proc.MainWindowTitle -match '^Aether( Desktop| controls| ·|$)'){'blocked';return}
if($field.Current.Name -match 'password|passcode|credit card|security code|one.time.code|terminal|API key|Message Aether'){'blocked';return}
$again=[System.Windows.Automation.AutomationElement]::FocusedElement
if(!$field.Equals($again) -or ![AetherText]::Write($hwnd,$field.Current.ProcessId,$value)){'blocked';return}
'typed'
`;

export async function windowsAction(action, value, signal, chrome = false) {
  if (process.platform !== 'win32') throw Error('Requires Windows');
  if (action !== 'close-app' && action !== 'type-text') {
    const browser = await browse(browserURL(action, value), chrome);
    return action === 'search' ? 'searched' : browser;
  }
  const typing = action === 'type-text';
  if (!(typing ? validText(value) : validName(value))) throw Error('Invalid input');
  return runProcess(
    ps,
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', typing ? typeScript : closeScript],
    Buffer.from(value, 'utf8').toString('base64'),
    system,
    signal,
    15000,
  );
}
