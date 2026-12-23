import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { childEnv } from './providers.mjs';

// Static WPF UI. Never interpolate application names, URLs or keys into this script.
// A private pipe receives four state flags and sends button events back to Node.
export const barScript = String.raw`
$ErrorActionPreference='Stop'
Add-Type -AssemblyName PresentationFramework
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$layout=@'
<Window xmlns='http://schemas.microsoft.com/winfx/2006/xaml/presentation'
 Title='Aether controls' Width='240' Height='36' WindowStyle='None'
 ResizeMode='NoResize' AllowsTransparency='True' Background='Transparent'
 Topmost='True' ShowInTaskbar='False' WindowStartupLocation='Manual'
 UseLayoutRounding='True' FontFamily='Segoe UI' FontSize='12'>
 <Window.Resources>
  <Style TargetType='Button'>
   <Setter Property='Cursor' Value='Hand'/>
   <Setter Property='Template'>
    <Setter.Value>
     <ControlTemplate TargetType='Button'>
      <Border Name='Surface' Background='Transparent' CornerRadius='14'>
       <ContentPresenter HorizontalAlignment='Center' VerticalAlignment='Center'/>
      </Border>
      <ControlTemplate.Triggers>
       <Trigger Property='IsMouseOver' Value='True'>
        <Setter TargetName='Surface' Property='Background' Value='#24FFFFFF'/>
       </Trigger>
      </ControlTemplate.Triggers>
     </ControlTemplate>
    </Setter.Value>
   </Setter>
  </Style>
 </Window.Resources>
 <Border Name='Frame' Background='#FA35343F' CornerRadius='18' BorderBrush='#68677B' BorderThickness='1'>
  <Grid Margin='3,0,5,0'>
   <Grid.ColumnDefinitions>
    <ColumnDefinition Width='28'/><ColumnDefinition Width='*'/>
    <ColumnDefinition Width='28'/><ColumnDefinition Width='21'/>
   </Grid.ColumnDefinitions>
   <StackPanel Name='Grip' Background='Transparent' Cursor='SizeAll' Orientation='Horizontal'
      HorizontalAlignment='Stretch' ToolTip='Drag to move' Margin='3,0,0,0'>
    <Rectangle Width='2' Height='5' RadiusX='1' RadiusY='1' Fill='#C6ACFF' Margin='1'/>
    <Rectangle Width='2' Height='10' RadiusX='1' RadiusY='1' Fill='#C6ACFF' Margin='1'/>
    <Rectangle Width='2' Height='15' RadiusX='1' RadiusY='1' Fill='#E2D9FF' Margin='1'/>
    <Rectangle Width='2' Height='9' RadiusX='1' RadiusY='1' Fill='#C6ACFF' Margin='1'/>
    <Rectangle Width='2' Height='6' RadiusX='1' RadiusY='1' Fill='#C6ACFF' Margin='1'/>
   </StackPanel>
   <Grid Grid.Column='1'>
    <TextBox Name='Entry' Background='Transparent' BorderThickness='0' Foreground='White'
       CaretBrush='White' VerticalContentAlignment='Center' MaxLength='140'
       ToolTip='Enter an app name and press Enter'/>
    <TextBlock Name='Hint' Text='Control computer' VerticalAlignment='Center' Foreground='#E7E6F0'
       IsHitTestVisible='False' Margin='2,0,0,0'/>
    <Button Name='Review' Foreground='#E3D6FF' Content='Review in Aether' Visibility='Collapsed'/>
   </Grid>
   <Button Grid.Column='2' Name='Mic' Height='28' ToolTip='Voice input'>
    <Grid>
     <Path Name='Glyph' Stroke='#F2F0FF' StrokeThickness='1.4' StrokeStartLineCap='Round' StrokeEndLineCap='Round'
       Data='M4 4 A3 3 0 0 1 10 4 L10 8 A3 3 0 0 1 4 8 Z M1 7 L1 8 A6 6 0 0 0 13 8 L13 7 M7 14 L7 17'/>
     <Rectangle Name='Halt' Width='11' Height='11' RadiusX='2' RadiusY='2' Fill='#FF9FAF' Visibility='Collapsed'/>
    </Grid>
   </Button>
   <Button Grid.Column='3' Name='Dismiss' Height='21' ToolTip='Close floating controls'>
    <Path Stroke='#C5C4CE' StrokeThickness='1.25' Data='M0 0 L8 8 M0 8 L8 0'/>
   </Button>
  </Grid>
 </Border>
</Window>
'@
$win=[Windows.Markup.XamlReader]::Parse($layout)
$area=[Windows.SystemParameters]::WorkArea
$win.Left=[Math]::Max($area.Left,$area.Right-$win.Width-14)
$win.Top=$area.Top+14
$grip=$win.FindName('Grip')
$field=$win.FindName('Entry')
$hint=$win.FindName('Hint')
$mic=$win.FindName('Mic')
$review=$win.FindName('Review')
$frame=$win.FindName('Frame')
$script:active=$false
$script:motion=$true
$script:loud=$false
$script:phase=0
function Emit([string]$s){ [Console]::Out.WriteLine($s); [Console]::Out.Flush() }
function Redraw {
  $hasText=$field.Text.Trim().Length -gt 0
  $hint.Visibility=if($hasText -or $review.IsVisible){'Collapsed'}else{'Visible'}
  if($script:active){
    $hint.Text=$script:liveStatus
    $mic.ToolTip='Stop'
  }elseif($hasText){
    $mic.ToolTip='Send app name'
  }else{
    $hint.Text='Control computer'
    $mic.ToolTip='Voice input'
  }
  $win.FindName('Glyph').Visibility=if($script:active){'Collapsed'}else{'Visible'}
  $win.FindName('Halt').Visibility=if($script:active){'Visible'}else{'Collapsed'}
}
function SubmitBar {
  if($script:active){ Emit 'stop'; return }
  if($review.IsVisible){ Emit 'focus'; return }
  $value=$field.Text.Trim()
  if($value.Length -gt 0){
    Emit ('app:' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($value)))
    $field.Clear()
  } else { Emit 'mic' }
}
$grip.Add_MouseLeftButtonDown({ param($sender,$eventArgs) if($eventArgs.LeftButton -eq 'Pressed'){ $win.DragMove() } })
$field.Add_TextChanged({ Redraw })
$mic.Add_Click({ SubmitBar })
$review.Add_Click({ Emit 'focus' })
$win.FindName('Dismiss').Add_Click({$win.Close()})
$win.Add_PreviewKeyDown({
  param($sender,$eventArgs)
  if($eventArgs.Key -eq 'Escape'){ $eventArgs.Handled=$true; Emit 'stop' }
  if($eventArgs.Key -eq 'Return' -and $field.IsKeyboardFocused){ $eventArgs.Handled=$true; SubmitBar }
})
$reader=[IO.StreamReader]::new([Console]::OpenStandardInput(),[Text.Encoding]::UTF8)
$script:pending=$reader.ReadLineAsync()
$timer=[Windows.Threading.DispatcherTimer]::new()
$timer.Interval=[TimeSpan]::FromMilliseconds(65)
$timer.Add_Tick({
  try {
    if($script:pending.IsCompleted){
      $flags=$script:pending.GetAwaiter().GetResult()
      if($null -eq $flags){$win.Close();return}
      if($flags -match '^[01]{3}[0-9]$'){
        $script:active=$flags[0] -eq '1'
        $waiting=$flags[1] -eq '1'
        $script:motion=$flags[2] -eq '1'
        $script:loud=$flags[3] -in '1','4','8'
        $script:liveStatus=@('Session active','Session active','Connecting','Listening','Hearing sound','Mic muted','Working','Check microphone','Speaking','Buffering audio')[[int]([string]$flags[3])]
        $field.IsReadOnly=$script:active
        $field.Visibility=if($waiting){'Collapsed'}else{'Visible'}
        $review.Visibility=if($waiting){'Visible'}else{'Collapsed'}
        $frame.BorderBrush=if($script:active){'#83D9CA'}else{'#68677B'}
        Redraw
      }
      $script:pending=$reader.ReadLineAsync()
    }
    if($script:active){$script:phase+=0.62}else{$script:phase+=0.15}
    for($i=0;$i -lt 5;$i++){
      $gain=if($script:loud){1.32}else{1.0}
      $scale=if($script:motion){0.72+0.28*[math]::Sin($script:phase+$i*1.2)}else{1.0}
      $grip.Children[$i].Height=(15-4*[math]::Abs($i-2))*$scale*$gain
    }
  }catch{$win.Close()}
})
$win.Add_ContentRendered({Emit 'ready'})
$timer.Start()
try{ [void]$win.ShowDialog() } finally { $timer.Stop(); $reader.Dispose() }
`;

export function parseEvent(line) {
  if (['ready', 'stop', 'mic', 'focus', 'hotkey-busy'].includes(line)) return { action: line };
  if (!/^app:[A-Za-z0-9+/]{1,760}={0,2}$/.test(line)) return null;
  const value = Buffer.from(line.slice(4), 'base64').toString('utf8').trim();
  return value && value.length <= 140 && !/[\x00-\x1f]/.test(value) ? { action: 'app', value } : null;
}

export function startBar(send, finish) {
  const exe = join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  );
  const host = process.argv[2] === '--desktop' ? process.argv[3] : null;
  const proc = spawn(
    host || exe,
    host ? ['--bar'] : ['-NoProfile', '-STA', '-NonInteractive', '-Command', barScript],
    {
      windowsHide: !host,
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  );
  let closed = false;
  const lines = createInterface({ input: proc.stdout });
  const timer = setTimeout(close, 7500);
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    lines.close();
    proc.stdin.end();
    if (proc.exitCode === null && !proc.killed) proc.kill();
    finish();
  }
  proc.once('error', close);
  proc.once('close', close);
  proc.stdin.on('error', close);
  proc.stdin.write('0010\n');
  lines.on('line', (line) => {
    const e = parseEvent(line);
    if (!e || closed) return;
    if (e.action === 'ready') clearTimeout(timer);
    send(e);
  });
  return {
    close,
    update(flags) {
      if (!closed && typeof flags === 'string' && /^[01]{3}[0-9]$/.test(flags))
        proc.stdin.write(flags + '\n');
    },
  };
}
