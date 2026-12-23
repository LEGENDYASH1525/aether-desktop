import { operate, clearMarks, drawMarks } from './access.mjs';
import { delay, guidance } from './ui/steps.js';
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
    typeof s === 'string' && s.length <= 600 && !!s.trim() && !/[\x00-\x1f\x7f-\x9f\u2028\u2029]/.test(s)
  );
}
export function searchURL(name) {
  if (!validName(name)) throw Error('Invalid search name');
  const url = new URL('https://www.google.com/search');
  url.searchParams.set('q', name.trim());
  return url.href;
}
export async function searchWeb(name, signal, run = runProcess) {
  await navigate('default ' + searchURL(name), signal, run);
  return 'searched';
}

// Hand a validated HTTPS URL to the registered protocol handler. Pass the URL as
// data on stdin, never as a file-system argument or part of a shell command.
const openHttps = String.raw`
$ErrorActionPreference='Stop'
$url=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
$uri=[Uri]$url
if(!$uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or !$uri.Host -or $uri.UserInfo){throw 'Invalid website'}
$launch=New-Object System.Diagnostics.ProcessStartInfo
$launch.FileName=$url
$launch.UseShellExecute=$true
[void][System.Diagnostics.Process]::Start($launch)
'defaultSent'
`;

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
$mode,$value=$value -split ':',2
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class AetherOrder {
 [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr parent);
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr handle,uint relation);
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr handle);
}
'@
$order=@{}
$handle=[AetherOrder]::GetTopWindow([IntPtr]::Zero)
while($handle -ne [IntPtr]::Zero -and !$order.ContainsKey($handle.ToInt64()) -and $order.Count -lt 8192){
 $order[$handle.ToInt64()]=$order.Count
 $handle=[AetherOrder]::GetWindow($handle,2)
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
    $hw=[IntPtr]::new([int]$element.Current.NativeWindowHandle)
    if(!$order.ContainsKey($hw.ToInt64()) -or $pattern.Current.IsModal -or !$element.Current.IsEnabled){continue}
    $found+=[pscustomobject]@{pattern=$pattern;handle=$hw;rank=$order[$hw.ToInt64()];element=$element;pid=$proc.Id}
  }catch{continue}
}
if($found.Count -eq 0){'missing';return}
$found=@($found | Sort-Object rank -Unique)
if($mode -eq 'close-both' -and $found.Count -ne 2){'notPair';return}
if($mode -eq 'close-second' -and $found.Count -lt 2){'noSecond';return}
$first=$found[0]
$state=[System.Windows.Automation.WindowVisualState]
switch($mode){
 'minimize' {$first.pattern.SetWindowVisualState($state::Minimized);'minimized';return}
 'maximize' {$first.pattern.SetWindowVisualState($state::Maximized);'maximized';return}
 'restore' {$first.pattern.SetWindowVisualState($state::Normal);'restored';return}
 'focus' {
   if($first.pattern.Current.WindowVisualState -eq $state::Minimized){$first.pattern.SetWindowVisualState($state::Normal)}
   if([AetherOrder]::SetForegroundWindow($first.handle)){'focused'}else{'blocked'}
   return
 }
 'close-second' {$found=@($found[1])}
 'close-app' {$found=@($first)}
 'close-both' {}
 'close-all' {}
 default {'blocked';return}
}
$sent=0
foreach($win in $found){
 try{
   if($win.element.Current.ProcessId -ne $win.pid -or !$win.element.Current.IsEnabled -or $win.element.Current.Name -match '^Aether( Desktop| controls| ·|$)'){continue}
   $win.pattern.Close()
   $sent++
 }catch{continue}
}
if(!$sent){'blocked'}elseif($sent -ne $found.Count){'partial'}elseif($sent -gt 1){'closedGroup'}else{'closed'}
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

export async function windowsAction(action, value, signal, retry = false) {
  if (process.platform !== 'win32') throw Error('Requires Windows');
  if (['control', 'locate', 'activate'].includes(action))
    return operate(action, value, signal, arrive, invokeMarker, retry);
  if (action === 'select-court' || action === 'select-search-by') {
    if (!validDirect(action, value)) throw Error('Invalid court');
    clearOverlays();
    return pointerTask(signal, courtScript, value);
  }
  if (action === 'navigate' || action === 'open-result') clearOverlays();
  if (action === 'open-result') {
    if (!validDirect(action, value)) throw Error('Invalid rank');
    return runProcess(
      ps,
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', resultScript],
      Buffer.from(value === 'best' ? '1' : value).toString('base64'),
      system,
      signal,
      35000,
    );
  }
  if (action === 'close-tab') {
    if (!validDirect(action, value)) throw Error('Invalid site');
    return runProcess(
      ps,
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', tabScript],
      Buffer.from(value, 'utf8').toString('base64'),
      system,
      signal,
      20000,
    );
  }
  if (validDirect(action, value))
    return action === 'navigate' ? navigate(value, signal) : pointer(value, signal);
  if (action === 'search') return searchWeb(value, signal);
  if (
    ![
      'close-app',
      'close-both',
      'close-second',
      'close-all',
      'focus',
      'restore',
      'minimize',
      'maximize',
      'type-text',
    ].includes(action)
  )
    throw Error('Unknown command');
  const typing = action === 'type-text';
  if (!(typing ? validText(value) : validName(value))) throw Error('Invalid input');
  return runProcess(
    ps,
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', typing ? typeScript : closeScript],
    Buffer.from(typing ? value : action + ':' + value, 'utf8').toString('base64'),
    system,
    signal,
    15000,
  );
}

import { existsSync } from 'node:fs';
import { webAddress, tabCommand } from './ui/apps.js';
const browsers = {
  chrome: 'Google/Chrome/Application/chrome.exe',
  edge: 'Microsoft/Edge/Application/msedge.exe',
  brave: 'BraveSoftware/Brave-Browser/Application/brave.exe',
  firefox: 'Mozilla Firefox/firefox.exe',
};
export function validDirect(action, value) {
  if (typeof value !== 'string') return false;
  if (action === 'select-search-by') return value === 'oa-number';
  if (action === 'select-court') return ['nagpur', 'mumbai', 'aurangabad'].includes(value);
  if (action === 'open-result') return /^(best|[1-5])$/.test(value);
  if (action === 'close-tab')
    return value.length <= 253 && tabCommand('close ' + value)?.value === value && validName(value);
  if (action === 'pointer')
    return /^(?:demo|chrome|center|hide|click|up|down|left|right|(?:top|bottom) (?:left|right)|(?:100|\d{1,2}),(?:100|\d{1,2}))$/.test(
      value,
    );
  const [browser, url, ...extra] = value.split(' ');
  return (
    action === 'navigate' &&
    !extra.length &&
    (browser === 'default' || Object.hasOwn(browsers, browser)) &&
    !!url &&
    webAddress(url) === url
  );
}
export function navigate(value, signal, run = runProcess) {
  if (!validDirect('navigate', value)) throw Error('Invalid website');
  const [name, url] = value.split(' ');
  const exe =
    name === 'default'
      ? null
      : ['ProgramFiles', 'ProgramFiles(x86)', 'LOCALAPPDATA']
          .map((k) => process.env[k])
          .filter(Boolean)
          .map((dir) => join(dir, browsers[name]))
          .find((x) => existsSync(x));
  if (!exe)
    return run(
      ps,
      ['-NoProfile', '-NonInteractive', '-Command', openHttps],
      Buffer.from(url).toString('base64'),
      system,
      signal,
      10000,
    );
  return new Promise((resolve, reject) => {
    const child = spawn(exe, [url], {
      env: childEnv(),
      cwd: system,
      detached: true,
      stdio: 'ignore',
      shell: false,
    });
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve('browserSent');
    });
  });
}
let speed = 'normal';
export function pointerSpeed(v) {
  if (!['slow', 'normal', 'fast'].includes(v)) return false;
  if (speed !== v) clearPointer();
  speed = v;
  return true;
}
export function clearOverlays() {
  clearMarks();
  clearPointer();
}
export async function guideDesktop(g, signal) {
  if (!guidance(g) || process.argv[2] !== '--desktop') return false;
  clearMarks();
  if (!(await arrive([g.x, g.y], signal))) return false;
  signal.throwIfAborted();
  return drawMarks([{ x: Math.round(g.x * 100), y: Math.round(g.y * 100) }], g.label);
}
async function arrive(xy, signal) {
  signal.throwIfAborted();
  await pointer(xy, signal);
  const start = Date.now(),
    id = sequence;
  while (marker && sequence === id && !settled && Date.now() - start < 3200) await delay(18, signal);
  signal.throwIfAborted();
  return !!marker && sequence === id && settled;
}
async function invokeMarker(signal, identity = '') {
  if (!marker || !settled) return 'noPointer';
  const [x, y] = point.map((n) => Math.round(n * 100));
  clearPointer();
  return runProcess(
    ps,
    ['-NoProfile', '-NonInteractive', '-STA', '-Command', invokePoint],
    Buffer.from([x, y, identity].join(':')).toString('base64'),
    system,
    signal,
    30000,
  );
}
let marker = null,
  point = [50, 50],
  timer = null,
  sequence = 0,
  settled = false;
export function nextPoint(v, [x, y]) {
  return (
    {
      'top left': [15, 15],
      'top right': [85, 15],
      'bottom left': [15, 85],
      'bottom right': [85, 85],
      center: [50, 50],
      up: [x, Math.max(0, y - 5)],
      down: [x, Math.min(100, y + 5)],
      left: [Math.max(0, x - 5), y],
      right: [Math.min(100, x + 5), y],
    }[v] || v.split(',').map(Number)
  );
}
export function clearPointer() {
  clearTimeout(timer);
  timer = null;
  marker?.kill();
  marker = null;
  settled = false;
  point = [50, 50];
}
async function pointer(v, signal) {
  if (v === 'chrome') return pointerTask(signal, chromeScript);
  if (v === 'hide') {
    clearPointer();
    return 'hidden';
  }
  if (v === 'click') {
    if (!marker || marker.exitCode !== null) return 'noPointer';
    if (!settled || timer) return 'moving';
    return invokeMarker(signal);
  }
  if (process.argv[2] !== '--desktop') return 'noPointer';
  clearTimeout(timer);
  timer = null;
  if (!marker) {
    const proc = (marker = spawn(
      process.argv[3],
      [speed === 'normal' ? '--pointer' : '--pointer-' + speed],
      { env: childEnv(), cwd: system, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: false },
    ));
    const cleanup = () => {
      if (marker === proc) clearPointer();
    };
    proc.once('exit', cleanup);
    proc.stdin.on('error', cleanup);
    proc.stdout.on('data', (bytes) => {
      if (proc === marker && bytes.at(-1) === sequence) settled = true;
    });
    await new Promise((resolve, reject) => {
      proc.once('error', () => {
        cleanup();
        reject(Error('Pointer unavailable'));
      });
      proc.once('spawn', resolve);
    });
  }
  const send = (xy) => {
    if (!marker) return;
    point = xy;
    settled = false;
    sequence = (sequence + 1) % 256;
    marker.stdin.write(pointerPacket(point, sequence));
  };
  if (v === 'demo') {
    const path = [
      [29, 32],
      [65, 24],
      [77, 54],
      [61, 72],
      [32, 65],
      [50, 50],
    ];
    const step = () => {
      send(path.shift());
      timer = path.length && marker ? setTimeout(step, 540) : null;
    };
    step();
    return 'demo';
  }
  send(Array.isArray(v) ? v : nextPoint(v, point));
  return 'pointed';
}
export const invokePoint =
  base +
  String.raw`
Add-Type -AssemblyName PresentationFramework
Add-Type @'
using System.Runtime.InteropServices;
public class ScreenSize {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int index);
}
'@
[void][ScreenSize]::SetProcessDPIAware()
$xy=$value.Split(':')
$x=[Math]::Round(([ScreenSize]::GetSystemMetrics(0)-1)*[int]$xy[0]/10000)
$y=[Math]::Round(([ScreenSize]::GetSystemMetrics(1)-1)*[int]$xy[1]/10000)
$p=New-Object System.Windows.Point($x,$y)
$e=[System.Windows.Automation.AutomationElement]::FromPoint($p)
if(!$e -or $e.Current.IsPassword -or !$e.Current.IsEnabled -or $e.Current.IsOffscreen){'blocked';return}
if($xy[2] -and ($e.GetRuntimeId() -join ',') -ne $xy[2]){'blocked';return}
$name=$e.Current.Name
$kind=$e.Current.ControlType.ProgrammaticName
if(!$name -or $name.Length -gt 100 -or $name -match '[\x00-\x1f]|password|passcode|one.time|api key|credit card|security code'){'blocked';return}
$process=Get-Process -Id $e.Current.ProcessId
$app=$process.ProcessName
if($app -match '^(Aether|CredentialUIBroker|consent|cmd|powershell|pwsh|WindowsTerminal|LogonUI|conhost|1Password|KeePass|Bitwarden)$'){'blocked';return}
$pattern=$null
$verb='Activate'
switch ($kind){
  'ControlType.Edit' {$verb='Focus'}
  'ControlType.ComboBox' {$verb='Focus'}
  'ControlType.TabItem' {$verb='Select'}
  'ControlType.RadioButton' {$verb='Select'}
  'ControlType.CheckBox' {$verb='Toggle'}
  'ControlType.Button' {}
  'ControlType.Hyperlink' {}
  'ControlType.MenuItem' {}
  default {'blocked';return}
}
if($verb -eq 'Focus'){
 if(!$e.Current.IsKeyboardFocusable){'blocked';return}
}else{
 $behavior=switch($verb){
  'Select' {[System.Windows.Automation.SelectionItemPattern]::Pattern}
  'Toggle' {[System.Windows.Automation.TogglePattern]::Pattern}
  default {[System.Windows.Automation.InvokePattern]::Pattern}
 }
 if(!$e.TryGetCurrentPattern($behavior,[ref]$pattern)){'blocked';return}
}
if([System.Windows.MessageBox]::Show("$verb '$name' in $app?",'Aether pointer','YesNo','Question','No') -ne 'Yes'){'cancelled';return}
if(!$e.Equals([System.Windows.Automation.AutomationElement]::FromPoint($p)) -or $e.Current.Name -ne $name -or $e.Current.IsPassword -or !$e.Current.IsEnabled -or $e.Current.IsOffscreen -or $e.Current.ControlType.ProgrammaticName -ne $kind){'blocked';return}
switch ($verb){
 'Focus' {$e.SetFocus()}
 'Select' {$pattern.Select()}
 'Toggle' {$pattern.Toggle()}
 default {$pattern.Invoke()}
}
'invoked'
`;

// Fixed point fractions retain sub-pixel precision even on 4K monitors.
export function pointerPacket([x, y], id) {
  const packet = Buffer.alloc(5);
  packet.writeUInt16LE(Math.round(x * 100), 0);
  packet.writeUInt16LE(Math.round(y * 100), 2);
  packet[4] = id;
  return packet;
}

// Keep the original UI Automation element until the overlay acknowledges arrival.
// Only a fixed Chrome target is supported. Never click an arbitrary window underneath.
const chromeScript = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName PresentationFramework
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class Tray {
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] public static extern IntPtr FindWindow(string cls,string title);
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int key);
}
'@
[void][Tray]::SetProcessDPIAware()
$w=[Tray]::GetSystemMetrics(0)-1
$h=[Tray]::GetSystemMetrics(1)-1
function Arrive($p){
 if($p.X -lt 0 -or $p.Y -lt 0 -or $p.X -gt $w -or $p.Y -gt $h){return $false}
 $xx=[int](10000*$p.X/$w)
 $yy=[int](10000*$p.Y/$h)
 [Console]::WriteLine("target $xx $yy")
 [Console]::Out.Flush()
 return ([Console]::ReadLine() -eq 'arrived' -and [Tray]::GetAsyncKeyState(27) -ge 0)
}
function Main {
 $hw=[Tray]::FindWindow('Shell_TrayWnd',$null)
 if($hw -ne [IntPtr]::Zero){
  try {
   $tray=[System.Windows.Automation.AutomationElement]::FromHandle($hw)
   $all=$tray.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   foreach($e in $all){
    $name=$e.Current.Name
    if($name -notmatch '^Google Chrome($|[ ,:.-])' -or !$e.Current.IsEnabled -or $e.Current.IsOffscreen){continue}
    $r=$e.Current.BoundingRectangle
    if($r.IsEmpty -or $r.Width -lt 5 -or $r.Height -lt 5){continue}
    $p=[System.Windows.Point]::new($r.X+$r.Width/2,$r.Y+$r.Height/2)
    $invoke=$null
    if(!$e.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern,[ref]$invoke)){continue}
    if(!$e.Equals([System.Windows.Automation.AutomationElement]::FromPoint($p))){continue}
    if(!(Arrive $p)){return 'cancelled'}
    if(!$e.Equals([System.Windows.Automation.AutomationElement]::FromPoint($p)) -or $name -ne $e.Current.Name){return 'cancelled'}
    $invoke.Invoke()
    return 'chromeTask'
   }
  } catch {return 'cancelled'}
 }
 # When Chrome isn't pinned, present a real launcher button in a small independent window.
 $file=$null
 foreach($dir in @($env:ProgramFiles,[Environment]::GetEnvironmentVariable('ProgramFiles(x86)'),$env:LOCALAPPDATA)){
   if(!$dir){continue}
   $path=Join-Path $dir 'Google\Chrome\Application\chrome.exe'
   if(Test-Path -LiteralPath $path -PathType Leaf){$file=$path;break}
 }
 if(!$file){return 'chromeMissing'}
 $window=New-Object Windows.Window
 $window.Title='Aether shortcut'
 $window.Width=230;$window.Height=66
 $window.WindowStyle='None';$window.ResizeMode='NoResize';$window.Topmost=$true
 $window.ShowInTaskbar=$false;$window.ShowActivated=$false
 $window.WindowStartupLocation='Manual'
 $window.Left=([Windows.SystemParameters]::PrimaryScreenWidth-230)/2
 $window.Top=[Windows.SystemParameters]::PrimaryScreenHeight*0.70
 $button=New-Object Windows.Controls.Button
 $button.Background='#1C1B2A';$button.Foreground='White';$button.BorderBrush='#AE98FC'
 $panel=New-Object Windows.Controls.StackPanel
 $panel.Orientation='Horizontal'
 $icon=[Drawing.Icon]::ExtractAssociatedIcon($file)
 if($icon){
  $img=New-Object Windows.Controls.Image
  $img.Width=30;$img.Height=30
  $img.Source=[Windows.Interop.Imaging]::CreateBitmapSourceFromHIcon($icon.Handle,[Windows.Int32Rect]::Empty,[Windows.Media.Imaging.BitmapSizeOptions]::FromEmptyOptions())
  [void]$panel.Children.Add($img)
 }
 $label=New-Object Windows.Controls.TextBlock
 $label.Text='   Google Chrome';$label.FontSize=16;$label.VerticalAlignment='Center'
 [void]$panel.Children.Add($label)
 $button.Content=$panel
 $window.Content=$button
 $script:result='cancelled'
 $button.Add_Click({
   if($script:result -eq 'cancelled'){
     $script:result='chromeTile'
     try{Start-Process -FilePath $file -ErrorAction Stop}catch{$script:result='chromeMissing'}
   }
   $window.Close()
 })
 $window.Add_ContentRendered({
  $p=$button.PointToScreen([Windows.Point]::new($button.ActualWidth/2,$button.ActualHeight/2))
  if((Arrive $p) -and $window.IsVisible -and $p.Equals($button.PointToScreen([Windows.Point]::new($button.ActualWidth/2,$button.ActualHeight/2)))){
    $button.RaiseEvent([Windows.RoutedEventArgs]::new([Windows.Controls.Primitives.ButtonBase]::ClickEvent))
  }else{$window.Close()}
 })
 [void]$window.ShowDialog()
 return $script:result
}
[Console]::WriteLine((Main))
`;

async function pointerTask(signal, script, court = '') {
  const missing = court ? 'courtMissing' : 'chromeMissing';
  if (process.argv[2] !== '--desktop') return 'needExe';
  signal.throwIfAborted();
  return new Promise((resolve) => {
    const proc = spawn(
      ps,
      [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-EncodedCommand',
        Buffer.from(script, 'utf16le').toString('base64'),
      ],
      { env: childEnv(), cwd: system, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true },
    );
    let buffer = '',
      done = false,
      started = false,
      watch;
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      clearInterval(watch);
      signal.removeEventListener('abort', abort);
      proc.kill();
      if (started) clearPointer();
      resolve(result);
    };
    const abort = () => finish('cancelled');
    const limit = setTimeout(abort, 15000);
    signal.addEventListener('abort', abort, { once: true });
    proc.stdin.on('error', abort);
    proc.on('error', () => finish(missing));
    proc.once('close', () => finish(missing));
    if (court) proc.stdin.write(court + '\n');
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buffer += chunk;
      while (buffer.includes('\n') && !done) {
        const i = buffer.indexOf('\n'),
          line = buffer.slice(0, i).trim();
        buffer = buffer.slice(i + 1);
        if (
          (court
            ? ['courtSelected', 'courtMissing', 'courtUnverified', 'cancelled']
            : ['chromeTask', 'chromeTile', 'chromeMissing', 'cancelled']
          ).includes(line)
        ) {
          finish(line);
          return;
        }
        const m = line.match(/^target (\d{1,5}) (\d{1,5})$/);
        if (!m) continue;
        if (started || +m[1] > 10000 || +m[2] > 10000) return abort();
        started = true;
        pointer([+m[1] / 100, +m[2] / 100], signal)
          .then(() => {
            if (done) return;
            let landed = 0;
            watch = setInterval(() => {
              if (!marker) return abort();
              if (settled && !landed) landed = Date.now();
              if (landed && Date.now() - landed >= 200) {
                clearInterval(watch);
                clearPointer();
                proc.stdin.end('arrived\n');
              }
            }, 16);
          })
          .catch(abort);
      }
    });
  });
}

// Inspect browser chrome only. Page content, tab titles and URLs never go to Gemini.
const browserControls = String.raw`
$ae=[System.Windows.Automation.AutomationElement]
$ct=[System.Windows.Automation.ControlType]
$walker=[System.Windows.Automation.TreeWalker]::ControlViewWalker
$selection=[System.Windows.Automation.SelectionItemPattern]::Pattern
$invoke=[System.Windows.Automation.InvokePattern]::Pattern
$valpat=[System.Windows.Automation.ValuePattern]::Pattern
function ReadControls($parent,$depth){
  if($depth -gt 18 -or $script:budget -le 0){return}
  $child=$walker.GetFirstChild($parent)
  while($child -and $script:budget -gt 0){
    $script:budget--
    $type=$child.Current.ControlType
    if($type -eq $ct::Document){
      if($documents -and !$child.Current.IsOffscreen){[void]$documents.Items.Add($child)}
    }elseif($type -eq $ct::TabItem){
      [void]$tabs.Add($child)
    }elseif($type -eq $ct::Edit){
      if($child.Current.Name -match '^(Address and search bar|Search or enter web address|Address bar|Search or enter address)$' -or $child.Current.AutomationId -eq 'addressEditBox'){
        [void]$bars.Add($child)
      }
    }elseif($type -notin @($ct::Document,$ct::Button,$ct::Menu,$ct::MenuItem,$ct::List,$ct::Tree,$ct::Window,$ct::Hyperlink)){
      ReadControls $child ($depth+1)
    }
    $child=$walker.GetNextSibling($child)
  }
}
`;
const browserTree = base + browserControls;
export const tabScript =
  browserTree +
  String.raw`
function Selected($tab){
  return $tab.GetCurrentPattern($selection).Current.IsSelected
}
function Verified($tab,$bar){
  if(!(Selected $tab) -or $bar.Current.HasKeyboardFocus -or $bar.Current.IsPassword){return $false}
  $address=$bar.GetCurrentPattern($valpat).Current.Value.Trim()
  if(!$address -or $address -match '[\s\\@]'){return $false}
  if($address -notmatch '^https?://'){$address='https://'+$address}
  $uri=$null
  if(![Uri]::TryCreate($address,[UriKind]::Absolute,[ref]$uri)){return $false}
  $site=$uri.IdnHost
  return ($site -eq $value -or $site -eq ('www.'+$value) -or ($value -eq 'youtube.com' -and $site -in @('m.youtube.com','music.youtube.com')))
}
function CloseSite {
  $wins=$ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)
  $unable=$false
  $last=$false
  foreach($win in $wins){
    $previous=$null
    $candidate=$null
    try{
      if($win.Current.ClassName -ne 'Chrome_WidgetWin_1' -or $win.Current.Name -match '^Aether( Desktop| controls| ·|$)'){continue}
      $proc=Get-Process -Id $win.Current.ProcessId -ErrorAction Stop
      if($proc.ProcessName -notin @('chrome','msedge','brave')){continue}
      $tabs=New-Object System.Collections.ArrayList
      $bars=New-Object System.Collections.ArrayList
      $script:budget=650
      ReadControls $win 0
      if($bars.Count -ne 1 -or !$tabs.Count){continue}
      $bar=$bars[0]
      $previous=$tabs | Where-Object {Selected $_} | Select-Object -First 1
      if(!$previous -or $bar.Current.HasKeyboardFocus){continue}
      $hint=[regex]::Escape(($value -split '\.')[0])
      $choices=@($previous)+@($tabs | Where-Object {!$_.Equals($previous) -and $_.Current.Name -match $hint})
      foreach($candidate in $choices){
        if(!(Selected $candidate)){
          $candidate.GetCurrentPattern($selection).Select()
          Start-Sleep -Milliseconds 270
        }
        if(!(Verified $candidate $bar)){continue}
        if($tabs.Count -lt 2){$last=$true;break}
        $button=$walker.GetFirstChild($candidate)
        while($button -and !($button.Current.ControlType -eq $ct::Button -and $button.Current.Name -match '^Close( tab)?(\s*\(Ctrl\+W\))?$')){
          $button=$walker.GetNextSibling($button)
        }
        if(!$button -or !$button.Current.IsEnabled){$unable=$true;continue}
        $click=$button.GetCurrentPattern($invoke)
        $others=@($tabs | Where-Object {!$_.Equals($candidate) -and $_.Current.ControlType -eq $ct::TabItem -and $_.Current.ProcessId -eq $proc.Id})
        if(!$others.Count -or !(Verified $candidate $bar)){return 'tabBlocked'}
        $click.Invoke()
        Start-Sleep -Milliseconds 220
        try{[void]$candidate.Current.Name;return 'tabPending'}catch{return 'tabClosed'}
      }
    }catch{$unable=$true}
    finally{
      try{
        if($previous -and $candidate -and !$previous.Equals($candidate) -and (Selected $candidate)){
          $previous.GetCurrentPattern($selection).Select()
        }
      }catch{}
    }
  }
  if($last){return 'tabLast'}
  if($unable){return 'tabBlocked'}
  return 'tabMissing'
}
CloseSite
`;

// Only visible result headings on a verified foreground Google results page.
// Browser titles stay in the local Windows confirmation dialog.
export const resultScript =
  browserTree +
  String.raw`
Add-Type -AssemblyName PresentationFramework
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class ResultWindow{
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
}
'@
function IsHeading($e){
 if($e.Current.LocalizedControlType -match '^heading'){return $true}
 try{
  $role=[System.Windows.Automation.AutomationProperty]::LookupById(30101)
  if($role -and $e.GetCurrentPropertyValue($role) -eq 'heading'){return $true}
 }catch{}
 return $false
}
function HeadingLink($e){
 if(IsHeading $e){return $true}
 $child=$walker.GetFirstChild($e)
 for($j=0;$child -and $j -lt 12;$j++){
  if(IsHeading $child){return $true}
  $child=$walker.GetNextSibling($child)
 }
 $parent=$walker.GetParent($e)
 return ($parent -and (IsHeading $parent))
}
function FollowResult{
 $h=[ResultWindow]::GetForegroundWindow()
 $w=$ae::FromHandle($h)
 if($w.Current.ClassName -ne 'Chrome_WidgetWin_1' -or (Get-Process -Id $w.Current.ProcessId).ProcessName -notin @('chrome','msedge','brave')){return 'resultMissing'}
 $tabs=New-Object System.Collections.ArrayList
 $bars=New-Object System.Collections.ArrayList
 $documents=@{Items=(New-Object System.Collections.ArrayList)}
 $script:budget=1000
 ReadControls $w 0
 if($bars.Count -ne 1 -or $documents.Items.Count -ne 1){return 'resultMissing'}
 $bar=$bars[0]
 $vp=$bar.GetCurrentPattern($valpat)
 $address=$vp.Current.Value
 if($bar.Current.HasKeyboardFocus -or $address -notmatch '^(https://)?(www\.)?google\.(com|co\.in)/search\?'){return 'resultMissing'}
 $doc=$documents.Items[0]
 $filter=[System.Windows.Automation.PropertyCondition]::new($ae::ControlTypeProperty,$ct::Hyperlink)
 $links=$doc.FindAll([System.Windows.Automation.TreeScope]::Descendants,$filter)
 $i=0
 foreach($link in $links){
  if(!$link.Current.IsEnabled -or $link.Current.IsOffscreen -or !(HeadingLink $link)){continue}
  $title=$link.Current.Name
  if(!$title -or $title.Length -gt 400 -or $title -match '[\x00-\x1f\u202a-\u202e\u2066-\u2069]'){continue}
  $i++
  if($i -ne [int]$value){continue}
  $click=$link.GetCurrentPattern($invoke)
  if([ResultWindow]::GetForegroundWindow() -ne $h -or $vp.Current.Value -ne $address){return 'resultMissing'}
  if([System.Windows.MessageBox]::Show("Open this visible search result?  $title",'Aether','YesNo','Question','No') -ne 'Yes'){return 'cancelled'}
  if($vp.Current.Value -ne $address -or $link.Current.Name -ne $title -or $link.Current.IsOffscreen -or !$link.Current.IsEnabled -or !(HeadingLink $link)){return 'resultMissing'}
  $click.Invoke()
  return 'resultOpened'
 }
 return 'resultMissing'
}
try{FollowResult}catch{'resultMissing'}
`;

// Only the verified MAT Court selector. Never send Enter, Tab, or form actions.
export const courtScript =
  String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type -ReferencedAssemblies 'Accessibility.dll' -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
using Accessibility;
public static class CourtUI {
 [StructLayout(LayoutKind.Sequential)] public struct Point { public int x,y; }
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
 [DllImport("user32.dll")] static extern short GetAsyncKeyState(int key);
 [DllImport("user32.dll")] static extern void keybd_event(byte key,byte scan,uint flags,UIntPtr extra);
 [DllImport("oleacc.dll")] static extern int AccessibleObjectFromPoint(Point p,out IAccessible acc,[MarshalAs(UnmanagedType.Struct)]out object child);
 public static string Value(int x,int y){
   IAccessible acc; object child;
   try{
     if(AccessibleObjectFromPoint(new Point{x=x,y=y},out acc,out child)==0)
       return acc.get_accValue(child);
   }catch{}
   return "";
 }
 public static bool Step(IntPtr h,int direction){
   if(direction!=1 && direction!=-1)return false;
   byte key=(byte)(direction==1?40:38);
   foreach(int k in new int[]{16,17,18,27,91,92})if(GetAsyncKeyState(k)<0)return false;
   if(GetForegroundWindow()!=h)return false;
   keybd_event(key,0,1,UIntPtr.Zero);keybd_event(key,0,3,UIntPtr.Zero);
   return true;
 }
}
'@
[void][CourtUI]::SetProcessDPIAware()
$city=[Console]::ReadLine()
` +
  browserControls +
  String.raw`
$choices=@('mumbai','nagpur','aurangabad')
function CurrentCity($box){
 $r=$box.Current.BoundingRectangle
 try{
  $v=$box.GetCurrentPattern($valpat).Current.Value.Trim()
  if($v -in $choices){return $v}
 }catch{}
 try{
   $items=$box.GetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern).Current.GetSelection()
   if($items.Length -eq 1 -and $items[0].Current.Name -in $choices){return $items[0].Current.Name}
 }catch{}
 $v=[CourtUI]::Value([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
 if($v -and $v.Trim() -in $choices){return $v.Trim()}
 if($box.Current.Name -in $choices){return $box.Current.Name}
 return ''
}
function FieldValue($c){
 try{
  $v=$c.GetCurrentPattern($valpat).Current.Value
  if($v -and $v -match '[a-z]'){return $v}
 }catch{}
 try{
  $a=$c.GetCurrentPattern([System.Windows.Automation.SelectionPattern]::Pattern).Current.GetSelection()
  if($a.Length -eq 1 -and $a[0].Current.Name){return $a[0].Current.Name}
 }catch{}
 $r=$c.Current.BoundingRectangle
 return [CourtUI]::Value([int]($r.X+$r.Width/2),[int]($r.Y+$r.Height/2))
}
function IsOA($v){
 $key=([string]$v -replace '[^a-z0-9]','')
 return ($key -match '^(by)?(oa|originalapplication)(no|number|num)$' -or ($original -and $key -match '^(by)?case(no|number)$'))
}
function SelectCourt {
 $oa=$city -eq 'oa-number'
 if(!$oa -and $city -notin $choices){return 'courtMissing'}
 $h=[CourtUI]::GetForegroundWindow()
 $w=$ae::FromHandle($h)
 if($w.Current.ClassName -ne 'Chrome_WidgetWin_1' -or (Get-Process -Id $w.Current.ProcessId).ProcessName -notin @('chrome','msedge','brave')){return 'courtMissing'}
 $tabs=New-Object System.Collections.ArrayList
 $bars=New-Object System.Collections.ArrayList
 $documents=@{Items=(New-Object System.Collections.ArrayList)}
 $script:budget=1000
 ReadControls $w 0
 if($bars.Count -ne 1 -or $documents.Items.Count -ne 1){return 'courtMissing'}
 $bar=$bars[0]
 $address=$bar.GetCurrentPattern($valpat)
 $url=$address.Current.Value
 if($bar.Current.HasKeyboardFocus -or $url -notmatch '^(https://)?(mat\.maharashtra\.gov\.in|webmat\.mahait\.gov\.in)/casestatus/?([?#].*)?$'){return 'courtMissing'}
 $filter=[System.Windows.Automation.PropertyCondition]::new($ae::ControlTypeProperty,$ct::ComboBox)
 $doc=$documents.Items[0]
 $box=$null
 foreach($c in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants,$filter)){
  if($c.Current.IsOffscreen -or !$c.Current.IsEnabled -or $c.Current.IsPassword){continue}
  if((CurrentCity $c) -in $choices){
   if($box){return 'courtMissing'}
   $box=$c
  }
 }
 if(!$box){return 'courtMissing'}
 if($oa){
   $courtRect=$box.Current.BoundingRectangle
   $candidate=$null
   $original=$false
   foreach($c in $doc.FindAll([System.Windows.Automation.TreeScope]::Descendants,$filter)){
    if($c.Equals($box) -or $c.Current.IsOffscreen -or !$c.Current.IsEnabled -or $c.Current.IsPassword){continue}
    $r=$c.Current.BoundingRectangle
    $v=FieldValue $c
    if($v -eq 'Original Application'){$original=$true;continue}
    $named=$c.Current.Name -match '^Case Search By\s*:?\s*$'
    $below=($r.Top -gt $courtRect.Bottom -and $r.Top-$courtRect.Bottom -lt 160 -and [Math]::Abs($courtRect.Left-$r.Left) -lt 35)
    if($named -or ($below -and ($v -match '^[-\s]*select[-\s]*$' -or (IsOA $v)))){
     if($candidate){return 'courtMissing'}
     $candidate=$c
    }
   }
   if(!$candidate){return 'courtMissing'}
   $box=$candidate
 }
 $rect=$box.Current.BoundingRectangle
 $x=[int]($rect.X+$rect.Width/2)
 $y=[int]($rect.Y+$rect.Height/2)
 $width=[CourtUI]::GetSystemMetrics(0)-1
 $height=[CourtUI]::GetSystemMetrics(1)-1
 if($x -lt 0 -or $y -lt 0 -or $x -gt $width -or $y -gt $height){return 'courtMissing'}
 $point=[System.Windows.Point]::new($x,$y)
 function StillHere {
   if([CourtUI]::GetForegroundWindow() -ne $h -or $address.Current.Value -ne $url -or !$box.Current.IsEnabled -or $box.Current.IsOffscreen -or !$box.Current.BoundingRectangle.Contains($point)){return $false}
   $hit=$ae::FromPoint($point)
   for($j=0;$j -lt 4 -and $hit;$j++){
     if($hit.Equals($box)){return $true}
     $hit=$walker.GetParent($hit)
   }
   return $false
 }
 if(!(StillHere)){return 'courtMissing'}
 [Console]::WriteLine(('target '+[int](10000*$x/$width)+' '+[int](10000*$y/$height)))
 [Console]::Out.Flush()
 if([Console]::ReadLine() -ne 'arrived' -or !(StillHere)){return 'cancelled'}
 if($oa -and (IsOA (FieldValue $box))){return 'courtSelected'}
 if((CurrentCity $box) -eq $city){return 'courtSelected'}
 $box.SetFocus()
 Start-Sleep -Milliseconds 150
 if(!(StillHere) -or !$box.Equals($ae::FocusedElement) -or (!$oa -and (CurrentCity $box) -notin $choices)){return 'courtMissing'}
 $expand=$null
 if($box.TryGetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern,[ref]$expand) -and $expand.Current.ExpandCollapseState -eq 'Expanded'){
   $expand.Collapse()
   Start-Sleep -Milliseconds 140
 }
 if($oa){
  $start=FieldValue $box
  if(IsOA $start){return 'courtSelected'}
  if($start -notmatch '^[-\s]*select[-\s]*$'){return 'courtUnverified'}
  # Prefer a precisely named accessible option. Use keys only if no pattern is exposed.
  $pick=$null
  try{
   $options=$box.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   foreach($opt in $options){
    if($opt.Current.IsEnabled -and (IsOA $opt.Current.Name)){
      $pat=$null
      if($opt.TryGetCurrentPattern($selection,[ref]$pat)){
        if($pick){return 'courtUnverified'}
        $pick=$pat
      }
    }
   }
  }catch{$pick=$null}
  if($pick){
    if(!(StillHere) -or !$box.Equals($ae::FocusedElement)){return 'cancelled'}
    $pick.Select()
    Start-Sleep -Milliseconds 450
    if($address.Current.Value -eq $url -and (IsOA (FieldValue $box))){return 'courtSelected'}
    return 'courtUnverified'
  }
  $previous=$start
  $count=0
  for($k=0;$k -lt 6;$k++){
    if(!(StillHere) -or !$box.Equals($ae::FocusedElement) -or (FieldValue $box) -ne $previous -or ![CourtUI]::Step($h,1)){return 'cancelled'}
    Start-Sleep -Milliseconds 320
    if(!(StillHere)){return 'courtUnverified'}
    $v=FieldValue $box
    if(IsOA $v){return 'courtSelected'}
    if(!$v){return 'courtUnverified'}
    if($v -eq $previous){break}
    $count++
    $previous=$v
  }
  while($count -gt 0 -and (StillHere) -and $box.Equals($ae::FocusedElement) -and (FieldValue $box) -eq $previous){
   if(![CourtUI]::Step($h,-1)){break}
   Start-Sleep -Milliseconds 220
   $previous=FieldValue $box
   if($previous -eq $start){break}
   $count--
  }
  return 'courtUnverified'
 }
 $goal=[array]::IndexOf($choices,$city)
 for($step=0;$step -lt 2;$step++){
   $before=(CurrentCity $box).ToLowerInvariant()
   $from=[array]::IndexOf($choices,$before)
   if($from -lt 0){return 'courtUnverified'}
   if($from -eq $goal){return 'courtSelected'}
   $direction=[Math]::Sign([int]($goal-$from))
   $expected=$choices[$from+$direction]
   if(!(StillHere) -or !$box.Equals($ae::FocusedElement) -or ![CourtUI]::Step($h,$direction)){return 'cancelled'}
   for($i=0;$i -lt 10;$i++){
     Start-Sleep -Milliseconds 150
     if($address.Current.Value -ne $url){return 'courtUnverified'}
     $after=CurrentCity $box
     if($after -eq $expected){break}
     if($after -and $after -ne $before){return 'courtUnverified'}
   }
   if($after -ne $expected){return 'courtUnverified'}
   if($after -eq $city){return 'courtSelected'}
 }
 return 'courtUnverified'
}
try{[Console]::WriteLine((SelectCourt))}catch{[Console]::WriteLine('courtUnverified')}
`;
