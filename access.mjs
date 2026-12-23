// Windows discovery runs locally. The bridge returns only positions and opaque runtime IDs.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { childEnv, runProcess } from './providers.mjs';
import { actionsList } from './ui/apps.js';
const system = join(process.env.SystemRoot || 'C:\\Windows', 'System32');
const ps = join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe');
const host = () =>
  process.platform === 'win32' && process.argv[2] === '--desktop' ? process.argv[3] : null;
export const scanScript = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName WindowsBase
Add-Type @'
using System;
using System.Runtime.InteropServices;
public class ScreenMap {
 [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
 [DllImport("user32.dll")] public static extern IntPtr GetTopWindow(IntPtr parent);
 [DllImport("user32.dll")] public static extern IntPtr GetWindow(IntPtr hwnd,uint cmd);
 [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
}
'@
[void][ScreenMap]::SetProcessDPIAware()
$width=[ScreenMap]::GetSystemMetrics(0)-1
$height=[ScreenMap]::GetSystemMetrics(1)-1
$query=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()))
$alternate=$query.StartsWith('1')
$query=$query.Substring(1)
function LabelKey([string]$name){
  return ($name.Normalize().ToLowerInvariant() -replace '\b(btn|button|option|tab|link|menu item)\b','' -replace '[^\p{L}\p{N}]','')
}
$needle=LabelKey $query
$ae=[System.Windows.Automation.AutomationElement]
$ct=[System.Windows.Automation.ControlType]
$walker=[System.Windows.Automation.TreeWalker]::ControlViewWalker
$targets=New-Object System.Collections.ArrayList
$clock=[Diagnostics.Stopwatch]::StartNew()
$script:limit=1200
function Inspect($root,$depth){
 if($depth -gt 19){return}
 $e=$walker.GetFirstChild($root)
 while($e -and $script:limit -gt 0 -and $clock.ElapsedMilliseconds -lt 4600 -and $targets.Count -lt 32){
   $script:limit--
   try{
     $c=$e.Current
     if($c.IsEnabled -and !$c.IsPassword){
       if($c.ControlType -in @($ct::Button,$ct::Hyperlink,$ct::TabItem,$ct::MenuItem,$ct::CheckBox,$ct::RadioButton,$ct::Edit,$ct::ComboBox)){
         $n=$c.Name
         $r=$c.BoundingRectangle
         if(!$c.IsOffscreen -and $n -and $n.Length -le 100 -and !$r.IsEmpty -and $r.Width -ge 7 -and $r.Height -ge 7 -and $n -notmatch 'password|passcode|one.time|api key|credit card|security code'){
           $x=[int]($r.X+$r.Width/2)
           $y=[int]($r.Y+$r.Height/2)
           if($x -ge 0 -and $y -ge 0 -and $x -le $width -and $y -le $height -and (!$query -or $n.IndexOf($query,[StringComparison]::OrdinalIgnoreCase) -ge 0 -or ($alternate -and $needle.Length -ge 2 -and (LabelKey $n) -eq $needle))){
             $p=[System.Windows.Point]::new($x,$y)
             if($e.Equals($ae::FromPoint($p))){
               $identity=$e.GetRuntimeId() -join ','
               if($identity){[void]$targets.Add(@{x=[int](10000*$x/$width);y=[int](10000*$y/$height);id=$identity;exact=($n -eq $query)})}
             }
           }
         }
       }elseif($c.ControlType -notin @($ct::Text,$ct::Image,$ct::ProgressBar,$ct::ScrollBar)){
          Inspect $e ($depth+1)
       }
     }
   }catch{}
   $e=$walker.GetNextSibling($e)
 }
}
$h=[ScreenMap]::GetTopWindow([IntPtr]::Zero)
for($i=0;$i -lt 160 -and $h -ne [IntPtr]::Zero;$i++){
 try{
  if([ScreenMap]::IsWindowVisible($h) -and ![ScreenMap]::IsIconic($h)){
    $root=$ae::FromHandle($h)
    $title=$root.Current.Name
    $cls=$root.Current.ClassName
    $r=$root.Current.BoundingRectangle
    if($title -and $title -notmatch '^Aether(\s|$)' -and $cls -notin @('Shell_TrayWnd','Progman','WorkerW','AetherControlBar') -and $r.Width -gt 150 -and $r.Height -gt 80){
      $processName=(Get-Process -Id $root.Current.ProcessId).ProcessName
      if($processName -notmatch '^(Aether|WindowsTerminal|cmd|powershell|pwsh|conhost|consent|CredentialUIBroker|LogonUI|LockApp|KeePass|1Password|Bitwarden)$'){
        Inspect $root 0
      }
      break
    }
  }
 }catch{}
 $h=[ScreenMap]::GetWindow($h,2)
}
[Console]::WriteLine((ConvertTo-Json -InputObject @($targets) -Compress))
`;
export function validControl(action, v) {
  if (typeof v !== 'string') return false;
  if (action === 'control') return actionsList.includes(v);
  if (!['locate', 'activate'].includes(action)) return false;
  if (/^\d+$/.test(v)) return +v >= 1 && +v <= 32;
  return (
    v.length <= 90 &&
    !!v.trim() &&
    !/[\x00-\x1f\x7f]|password|passcode|one.time|api key|token|secret/i.test(v)
  );
}
export function validateTargets(values) {
  if (!Array.isArray(values) || values.length > 32) throw Error('Control scan failed');
  return values.filter(
    (t) =>
      t &&
      [t.x, t.y].every((n) => Number.isInteger(n) && n >= 0 && n <= 10000) &&
      typeof t.id === 'string' &&
      /^-?\d+(?:,-?\d+){0,32}$/.test(t.id),
  );
}
export function marksPacket(points, label = '') {
  if (!points.length || points.length > 32 || typeof label !== 'string' || label.length > 80)
    throw Error('Invalid annotation');
  const b = Buffer.alloc(3 + points.length * 4 + label.length * 2);
  b[0] = points.length;
  points.forEach(({ x, y }, i) => {
    if (![x, y].every((n) => Number.isInteger(n) && n >= 0 && n <= 10000))
      throw Error('Invalid position');
    b.writeUInt16LE(x, 1 + i * 4);
    b.writeUInt16LE(y, 3 + i * 4);
  });
  b.writeUInt16LE(label.length, 1 + points.length * 4);
  b.write(label, 3 + points.length * 4, 'utf16le');
  return b;
}
let layer = null,
  numbers = [];
export function clearMarks() {
  const old = layer;
  layer = null;
  numbers = [];
  old?.kill();
}
export async function drawMarks(points, label = '') {
  if (!host()) return false;
  const packet = marksPacket(points, label);
  clearMarks();
  const proc = (layer = spawn(host(), ['--marks'], {
    cwd: system,
    env: childEnv(),
    stdio: ['pipe', 'pipe', 'ignore'],
  }));
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (layer === proc) clearMarks();
      resolve(false);
    }, 3000);
    const exit = () => {
      clearTimeout(timer);
      if (layer === proc) clearMarks();
      resolve(false);
    };
    proc.once('error', exit);
    proc.once('exit', exit);
    proc.stdin.on('error', exit);
    proc.stdout.once('data', () => {
      clearTimeout(timer);
      if (layer !== proc) return resolve(false);
      if (!label) numbers = points;
      resolve(true);
    });
    proc.stdin.write(packet);
  });
}
export async function operate(action, v, signal, move, click, retry = false) {
  signal.throwIfAborted();
  if (!validControl(action, v)) throw Error('Invalid control');
  if (!host()) return 'needExe';
  if (action === 'control' && v === 'clear') {
    clearMarks();
    return 'hidden';
  }
  if (action === 'control' && v !== 'numbers') {
    clearMarks();
    return runProcess(host(), ['--control', v], '', system, signal, 3500);
  }
  let target;
  if (action !== 'control' && /^\d+$/.test(v)) {
    target = numbers[+v - 1];
    if (!target) return 'expired';
  } else {
    clearMarks();
    const query = action === 'control' ? '' : v;
    const raw = await runProcess(
      ps,
      ['-NoProfile', '-NonInteractive', '-STA', '-Command', scanScript],
      Buffer.from((retry && query ? '1' : '0') + query).toString('base64'),
      system,
      signal,
      9500,
    );
    signal.throwIfAborted();
    const matches = validateTargets(JSON.parse(raw));
    if (!matches.length) return 'noMatch';
    const exact = matches.filter((t) => t.exact === true);
    if (action !== 'control' && matches.length > 1 && exact.length !== 1) return 'ambiguous';
    if (action === 'control') {
      if (!(await drawMarks(matches))) return 'noMatch';
      return 'numbered';
    }
    target = exact[0] || matches[0];
  }
  clearMarks();
  if (!(await move([target.x / 100, target.y / 100], signal))) return 'cancelled';
  if (action === 'locate') return 'located';
  return click(signal, target.id);
}
