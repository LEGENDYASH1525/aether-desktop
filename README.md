<p align="center"><img src="ui/mark.svg" alt="" width="64"></p>

# Aether Desktop 0.3.5

A Windows x64 preview for local desktop commands, optional AI assistance and opt-in voice and screen guidance. The MIT-licensed app has no npm runtime dependencies. Online models have their own account, eligibility and billing requirements.

## Run from GitHub

Choose **Code → Download ZIP**, extract the entire archive, then open **Start.cmd** with Node.js 24+ installed. Local tools work without a key. For optional Gemini Live, open **Voice.cmd** and enter your own key in the local prompt. Never put keys in source files, issues or screenshots. See [Developer setup](#developer-setup) to build the native Windows app.

## Start on Windows with a built package

1. Install [Node.js 24 or later](https://nodejs.org/) and use Microsoft Edge, Chrome or Brave. Aether uses Windows PowerShell 5.1 for Windows accessibility operations.
2. Extract the Windows ZIP to its own folder. This preview is unsigned. Check the source and the publisher of your download before running it. A signature on a previous release does not cover this build.
3. Open **Aether.exe** as your normal Windows user. Leave the key empty to use local tools. If a key is already saved, Aether goes straight to the app.
4. Choose **Try controls** and enter `Click 2` or `Point to Next`. This silent practice player stays in Aether and never controls another app.

The EXE unpacks the runtime in a fresh temporary folder, starts a local Node service and opens a Chromium app window. It attempts cleanup on exit. Closing the main window stops the desktop session. A browser can take several seconds to report that the window closed.

## Faster voice commands in 0.3.5

1. Open **Microphone → Test microphone**. Choose the input you actually use. Check that the level moves when you talk. **Done** closes the local test. No API key or cloud session is needed for this check.
2. Open **Microphone → Gemini Live** and confirm. Watch the bar for **Listening**. **Hearing sound** means the microphone detects sound. Look for your words in the chat to check what Gemini transcribed. **Speaking** means Aether is playing audio.
3. Try a single short request such as `Open Notepad`. If your command is complete and Aether is still waiting, press **Finish turn** once in the main window. This queues an end-of-speech signal and leaves the mic on. Check the target before repeating any command.
4. Under **Settings → Live preferences → End of speech**, Fast is the default for short commands (350 ms silence setting). Choose Relaxed (750 ms) if you pause between words. Gemini default omits the custom detection settings. These intervals are speech detection settings, not total response times. Settings and input choice last for the current window.

After confirmation and mic access, Aether captures 40 ms packets during connection setup. It buffers up to eight seconds in memory while starting, then up to 4.8 seconds during an upload stall. The bar shows **Catching up** in the main window during a backlog. An extended stall stops the session with a warning. Mute clears queued audio. An upload already sent cannot be recalled. Stop ends the stream. Audio-only mode uses less bandwidth than sharing the screen.

**Check microphone** on the floating bar means the input is quiet, blocked or stalled. Look at the main window for the specific state. If the mic stays quiet while you talk, stop the session, test the correct input and check permissions. If the chat heard you correctly but an action is waiting, check for a review prompt in Aether. For app control, switch to the intended app when prompted. Text entry keeps its full three-second countdown.

## Use the screen with your voice

Choose **Live screen**. The browser asks which screen, tab or window to capture. Check the preview and select **Share screen and microphone** only when ready. Use a test window without private information. The Gemini service receives mic audio, typed live messages, your speaking preferences and compressed images of the selected view. Usage may cost money. Sessions have a 15-minute limit and the provider can disconnect earlier.

| Choice | Behavior |
| --- | --- |
| Guide only | Ask “Where is the play button?” Aether can show a marker in the preview. Its local API blocks desktop actions during guidance. |
| Review actions | See each proposed desktop action or an ordered set of steps. Approve or cancel in Aether. Approval covers the displayed steps. A separate Windows dialog confirms pointer activations. |
| Primary display option | When sharing the entire primary monitor, you can also place the temporary pointer and label on that display. Leave this unchecked for other displays. Markers can be inaccurate. |
| Pause screen | Stops new images and hides the preview while the call continues. Resume to send images again. |
| Mute mic | Stops new mic audio. Images can still be sent. Type into the chat while muted. |
| End sharing | Stops both capture tracks and the call. The browser's stop-sharing control also ends the call. |

The stream sends at most about one JPEG per second, with a longest edge of 1,120 pixels. An unchanged image can wait about four seconds before refresh. Once a frame has gone to a provider, pausing cannot recall it. The capture picker limits images. Windows commands in Review actions can still act outside the shared window.

For a single image, choose **Capture a window** and review the attachment before sending to an installed Ollama vision model or Codex. This path ends the capture immediately.

### Voice and keys

- Set **Settings → Live preferences** for voice, pointer speed, a response style or a conversation language. Options include Hinglish, Hindi, Marathi and Indian English. The provider determines voice availability and pronunciation. Preferences last for this app session.
- In the launcher, **Remember key on this PC** saves the optional Gemini API key in Windows Credential Manager for your current Windows account. It checks that the stored value reads back correctly. It cannot verify your provider access until you connect.
- Run **Key Settings.cmd** from the extracted Windows package or hold Shift when opening the EXE. Leave the field blank and Remember checked to reuse the saved key. Uncheck Remember for a temporary key or local-only session. **Forget key** deletes the stored copy. Revoke exposed keys with the provider.
- **Microphone → Gemini Live** starts an audio-only session after a separate prompt. In this mode, a single spoken app, browser, media or typing request can run directly. Use headphones and stop voice around other people. Multi-step plans and bulk closures require review. **Windows dictation** instead transcribes one phrase using an installed Windows speech language. Edit the phrase before submitting it.
- A Live session can propose asking Codex. Review the outgoing question and separately decide whether to share an answer excerpt with Google. These services use separate accounts.

## Control the desktop

Select **Control computer** for the draggable 240 × 36 floating bar. The packaged version starts at the top center of the primary display. Windows scaling applies. Leave the main window open. Type in the bar with the intended app in front or switch to the target during the countdown. If an approval is waiting, switch back to Aether. Press **Esc** in Aether to stop. With the native bar visible, **Ctrl+Alt+Space** opens voice options or stops active work. **Ctrl+Alt+Esc** and two quick Esc presses also request a stop. Shortcut registration can fail when another app owns a shortcut.

| Example | What to expect |
| --- | --- |
| `Open Chrome` | The packaged app glides to a verified taskbar shortcut or a temporary Chrome tile. Pin Chrome on the primary taskbar for best results. |
| `Open Chrome and go to youtube.com` | Sends an HTTPS address to a browser. If the named browser is missing, Windows handles the URL. |
| `Search YouTube for guitar lessons` | Opens an encoded search. Google, GitHub, Wikipedia, Maps, DuckDuckGo and Bing are supported too. |
| `Close youtube.com` | Tries to close one verified tab in Chrome, Edge or Brave. Keeps a last tab open. Select the desired tab first when several match. Address bars and close labels vary by browser and language. |
| `Open Excel` or `Open SKlauncher` | Looks in the Windows Start catalog. With no local match the app name may go to a Google search. Use **Ctrl+K → Launch an app** to select a trusted local EXE or JAR. Java associations are required for JARs. |
| `Switch to Chrome`, `Minimize Excel`, `Restore Excel` | Requests a normal Windows action. |
| `Close Chrome`, `Close both Chrome windows`, `Close all Chrome windows` | Asks one, exactly two, or all matching windows to close normally. Save prompts remain yours. |
| `Type Hi how are you` | Select an editable text field during the three-second countdown. Aether sends one line without Enter. Never dictate a secret. |
| `Show numbers` then `Click 3` | Labels up to 32 visible accessible controls for 24 seconds. Checks the selected control again and asks for confirmation. |
| `Point to Play`, `Click Play` | Looks for a matching accessible label. If several match, use a displayed number. Tab selection, checkbox toggling and focusing an editable field depend on Windows UI Automation support. |
| `Demonstrate mouse movement`, `Move pointer to 25,60` | Moves Aether's separate overlay over the primary monitor. Positions are percentages from the top left. `Click pointer` requires confirmation. |
| `Scroll down`, `Next tab`, `Go back`, `Zoom in` | Sends a fixed wheel or browser shortcut to the foreground window. |
| `Volume up`, `Next track`, `Toggle mute` | Sends Windows media controls. Play/pause is a toggle. |

The local parser understands a limited set of English commands. Accessibility support varies. Custom-drawn games, elevated apps, remote desktops, secondary monitors and hidden controls can fail. There is no general terminal tool. A launch request or shortcut being sent does not prove the final state of another app.

## Workflows

Type `Open Notepad then wait 2 seconds then type Hello` or open **Workflows**. Edit one command per line, inspect the proposed steps and choose **Run**. Up to eight steps are supported. A wait can last 1 to 10 seconds. Unavailable targets or failed actions stop the sequence. Stop skips future steps but cannot undo commands already sent. Timers continue separately until canceled.

**Draft with AI** sends your goal and any shown attachment to the selected provider after you choose Send. The returned plan has to pass the command parser and local review. Choose **Save in session** for a temporary favorite or **Download JSON** for a plain-text copy. Imported files open in the editor and cannot run on import. Check every destination and keep secrets out of exports.

## Developer setup

Extract the matching source ZIP. The following commands run the automated tests and open the source app.

```sh
node --test test.mjs
node server.mjs
```

On Windows, **Start.cmd** runs local tools. **Voice.cmd** asks for a temporary key each time. Keep the console open. The source launcher uses a WPF control bar. The native pointer, numbered desktop labels, media and browser shortcuts require the built EXE. The web UI also runs on Linux and macOS for development. If needed, `node server.mjs --no-open` prints a private launch URL. Never share that URL.

For cloud coding answers, install the official Codex CLI and sign in separately. The adapter uses a new temporary directory and a read-only, ephemeral CLI session. For local questions, run Ollama on port 11434 with a downloaded model. Review the provider's remote access settings. Each typed model request sends the current prompt and selected attachment. Earlier messages stay out of that request.

To build the x64 GUI executable, install Zig 0.13.0 and ImageMagick 7. Put `zig` and `magick` on PATH or set `ZIG` to an absolute compiler path. Run `node build-windows.mjs`. The build verifies the Windows GUI header and the embedded runtime files, then writes the EXE and its SHA-256 digest under `dist/`. No signing key is included.

This is an independent implementation inspired by [ULTRON](https://github.com/TirthPatel006/ULTRON), [OpenDive](https://github.com/elreco/opendive), [Open Skydive](https://github.com/Valen-Team/open-skydive) and [Freefall](https://github.com/walidboulanouar/freefall). It bundles none of their code or branding. There is no automatic upstream installer. See [testing](TESTING.md), [privacy and security](SECURITY.md) and the [MIT license](LICENSE).

### Following a search in 0.3.5

Say “Open MAT case status” to go directly to the Maharashtra Administrative Tribunal case-status page. After a Google search for MAT court status, “Open website” uses that address for up to two minutes or until another desktop action. This shortcut works even if the results page has no accessible links.

For other Google searches, keep Chrome, Edge or Brave in front and use “Open first result” or “Open second result”. This counts visible, accessible result headings and may include ads. Check the local title prompt before accepting. Results depend on browser accessibility and the language of the browser controls. If a result cannot be verified, provide the domain instead. “Show numbers” remains a separate command. Press Esc to dismiss existing labels.

### MAT Court dropdown

With the Windows EXE, keep Case Status visible on your primary screen in Chrome, Edge or Brave. Leave the dropdown closed. Say “Use your mouse and choose Nagpur court” or type “Select Nagpur court”. If Aether has focus, switch to the browser during the countdown. The overlay moves to the accessible Court field. The helper focuses the field, uses arrow keys in the observed Mumbai, Nagpur, Aurangabad order and verifies each change. No Enter, CAPTCHA interaction or form submission is part of this command. Changes to the site or missing accessibility data may prevent verification.

### Recovery and OA Number in 0.3.5

On the Windows MAT Case Status page, keep both dropdowns visible on the main display. Select **Original Application** as Case Type and leave Case Search By at its initial placeholder. Say or type `Select OA number`. Aether tries a matching accessible option first. If the option has no selection interface, it can move through up to six choices, checking after each move. This may briefly select other search methods. It tries to restore the starting option when no match is found. Verify the result before continuing. No case number, CAPTCHA or Submit action is needed. Try `Choose Nagpur court then select OA number` as a reviewed workflow.

For eligible failures, Aether tries a second local approach. Examples include refreshing an app list, matching alternate labels, giving a window time to appear, or launching Chrome from its installed app entry when the taskbar pointer misses it. A rejected, blocked or uncertain action stops the local retry. Stop cancels the wait. Aether never automatically replays typing, form submission or window closure in this recovery loop.

During a Gemini Live session a recoverable failure can be returned to the model for a different proposal. Aether allows up to two recovery proposals of up to three steps each before asking for clarification. Review proposals before allowing them. With Codex or Ollama selected for typed commands, you can choose to send the failed step and its status for a new draft. Completed workflow steps are left out. The draft opens in the editor. Providers can fail or return unsuitable suggestions. No model is called by local recovery alone.
