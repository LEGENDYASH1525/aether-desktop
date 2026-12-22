<p align="center"><img src="ui/mark.svg" alt="" width="64"></p>

# Aether Desktop

A Windows-first desktop companion with a reactive light field, local commands and optional AI connections. Early preview **0.2.3** • MIT • zero npm runtime dependencies

When the Codex CLI is detected, Aether selects it for questions. Gemini Live handles speech and requests desktop actions. You can review the question before sending it to Codex and choose whether Gemini may read back the answer. Simple commands work without either provider.

### What's new in 0.2.3

- Open YouTube and say **Now search for jazz** to stay on YouTube. You can also say **Open Chrome and go to YouTube and search for jazz**. Use **Search Google for jazz** for a web search. In chat, the destination appears above the message box before you send.
- The home screen has both **Set a timer** and **Gemini Live**. In a call, say **Set a timer for five minutes** or **Cancel timer**. The timer runs in the open window even if you stop voice. A new timer replaces the existing one.
- **Mute mic** pauses microphone input and keeps the call open for playback. **Unmute mic** resumes it. Use **Stop** to disconnect. A connected session may still incur charges while muted.

### Try browser control from source

1. Extract the source and run **Voice.cmd** with Node.js 24 or newer. Enter your Gemini API key in the masked prompt. To try typed commands without a key, use **Start.cmd**.
2. Select **Gemini Live** and confirm the microphone connection. Say **Open Chrome** and wait for the launch response.
3. Say **Search YouTube dot com**. Aether requests the YouTube homepage in Chrome. Then try **Search YouTube for piano lessons** or **Search for beginner guitar chords**.

The same commands work in chat and the floating bar. You can also say **Open Chrome and search YouTube for jazz** in one request. After a successful Chrome launch request, Aether prefers Chrome until you switch sessions, start a new chat, open another recognized browser or request a successful Chrome close. It uses the Windows default browser when it cannot locate Chrome in a standard installation folder.

Direct destinations include YouTube, Google, Google Maps, Gmail, GitHub, Wikipedia, Reddit and Spotify (say **open Spotify.com** to bypass the desktop app). For other sites use **search for example.com** to see Google results. Keep search terms public and at most 240 characters. Aether can request a page or results. It cannot verify page loads, click results or read the page.

Check the launcher's title for version 0.2.3. Older EXEs contain their own copies of the source.

## Windows app

**Aether.exe** is an unsigned portable Windows x64 launcher. It uses your installed Node.js 24+ and Edge, Chrome or Brave. Open it, leave the masked field empty for local use or supply a Gemini API key for voice, and click **Open Aether**. The app extracts its own files to a separate temporary folder, runs without a console and attempts to clean up when the local service exits. The source ZIP contains the build instructions and code. No keys are included.

| Say or type | Expected action |
| --- | --- |
| Open Chrome | Ask Windows to launch the matching app directly. |
| Search YouTube.com | Open the YouTube homepage. |
| Search YouTube for jazz | Open video results in the preferred browser. |
| Search for coffee shops in Chrome | Ask Chrome to open Google results. |
| Open Canva | If there is no local match, search Google for Canva in the default browser. |
| Close SKlauncher | Request a normal close of one matching window. Save dialogs remain under your control. |
| Hi how are you, type this | Click the intended text field during the three-second countdown. Aether types one line without pressing Enter. |
| Type hello | Same behavior, with the command first. Esc in Aether or Stop cancels the countdown. |

Windows desktop commands run before the chat model when there is no attached screenshot. Only use voice in a trusted environment. A misheard command may open a browser, close a window, or insert words into the wrong field. An app that does not expose a standard editable control may reject text input. Aether does not force-quit processes or send Enter.

## Run from source on Windows

1. Install [Node.js 24 LTS or newer](https://nodejs.org/). Use a current version of Edge, Chrome or Brave.
2. [Download the source ZIP](https://github.com/LEGENDYASH1525/aether-desktop/archive/refs/heads/codex/aether-browser-voice.zip) and extract it. Review the launcher and source before running them.
3. Double-click **Start.cmd** in the extracted folder. Leave the console open. No API key, npm install or admin rights are required for local commands.
4. Try **set a timer for 5 minutes**, **system info**, **open Notepad** or **what time is it?**. Open the top menu to switch providers.

The launcher opens a Chromium app window backed by a service on your own computer. If the window does not open, run `node server.mjs --no-open` and open the private link from the terminal on that machine. Never share that link. Close the console to shut down. This is a source release, without a signed installer.

## Control computer

Select **Control computer** in the header or under **Ctrl+K**. On Windows this opens a separate borderless 240 × 36 bar at the top right of your main monitor. Drag the animated bars on its left to move it. The × closes the bar. Windows display scaling applies. Leave the main window open for voice setup and approvals. The separate compact-view icon still opens a larger chat window.

The EXE provides its own native Win32 bar. The source launcher uses Windows PowerShell and WPF. If the bar fails to start, the app offers controls inside the main window. If a managed PC blocks this feature, use **Ctrl+K → Launch an app**. Other platforms use browser Picture-in-Picture when available and close an oversized browser frame automatically.

- Type **Chrome**, **open Microsoft Excel** or **SKlauncher** and press Enter. When a lookup has no local match, the search term goes to Google. Use only public application names.
- Press the microphone with the field empty to open Gemini Live confirmation when a key is configured, or the voice menu otherwise. For Gemini Live, supply a key at startup or use **Voice.cmd** from source. During a session, press the stop button or Esc to end it. Closing the floating bar during a live call also ends the call.
- Select **Review in Aether** to return to a pending request. If the browser does not bring Aether forward, switch back with Alt+Tab. A single exact match opens immediately without a dialog. If a picker appears, selecting an app launches it immediately. Windows handles the request, so a successful handoff cannot verify a window actually appeared.

### Find an application

Aether queries the current user's Start menu with [Get-StartApps](https://learn.microsoft.com/en-us/powershell/module/startlayout/get-startapps). Under **Ctrl+K → Launch an app**, search the list or select **Refresh** after installing software. When the name has more than one match you choose which to use. If discovery fails, the fallback list checks common locations for Chrome, Excel, Paint, Calculator and Notepad.

For portable programs such as SKlauncher, use **Choose and open EXE or JAR…** in the same picker. Select a trusted file on a local drive to launch it immediately. A JAR opens with its Windows file association, which must be configured for Java. If an archive utility opens instead, use the EXE version. Manually added programs stay available until the Aether service exits. The installed-app list stays local. Unmatched search terms, selected screenshots and live audio may leave the computer.

Aether does not grant administrator privileges or install software.

## Choose how to use it

| Mode | Setup | What happens |
| --- | --- | --- |
| Local tools | Start.cmd | Timers, date, memory summary, and direct launches of Windows Start apps and manually selected local programs. A command parser handles a small English vocabulary. |
| Windows dictation | Microphone → Windows dictation | Uses System.Speech with an installed recognition language and default microphone. Dictate one phrase, then edit and send it. |
| Ollama | Run [Ollama](https://ollama.com/) with a downloaded model. Choose Local tools → Ollama. | Aether queries the server at `127.0.0.1:11434`. Use a local vision model for images. Check your Ollama cloud settings. |
| Codex | Install the [official CLI](https://developers.openai.com/codex/cli/), run `codex login` outside the app, then restart Aether. | Review the prompt before it goes to Codex. Each question gets its own temporary working directory and read-only CLI session. No automatic project edits. |
| Gemini Live | In Aether.exe or **Voice.cmd**, enter your own Gemini API key in the hidden local prompt. Select the microphone → Connect microphone. | Audio streams to Google for up to 15 minutes. With Codex selected, ask a question, launch a Windows application or request a browser search. Unique app matches open directly. Codex handoffs still ask for approval. |

Online services may use a subscription allowance or incur charges. You need eligible accounts and service access. Keep keys out of chat, issues and source files. Aether never asks for your GitHub token.

### How to try the voice handoff

1. With Codex selected and a Gemini Live session running, say “Write a JavaScript function that converts seconds to minutes.”
2. Review Gemini’s proposed question. Declining keeps it out of Codex.
3. If you approve, the text reply appears in Aether. A separate prompt lets you send the displayed excerpt to Google for a spoken summary. You can decline and keep reading locally.
4. Press **Esc** or **Stop** to end the session. Nearby speech or a recognition mistake could launch an app. The microphone stays active during Codex confirmations until you stop it. Use headphones and avoid private conversations.

### Screen and controls

- **Capture screen** uses the browser picker for one frame. Capture stops immediately afterward. Select Codex or Ollama, enter a question, and review the JPEG preview before sending. Remove it with the × button to discard it.
- **Space** opens voice input outside text fields. **Ctrl+K** opens tools including Windows dictation and timers. **Shift+Enter** adds a line. **Esc** stops the active request. Cancel timers separately.
- The volume icon uses a local English speech synthesis voice if installed. The larger compact chat view uses Document Picture-in-Picture on supported browsers. The waveform responds to incoming speech and playback. Settings include three colors and a motion switch.
- History lives in memory until you reload or clear it. Only the current prompt and attachment are submitted for typed questions. Earlier messages are not automatically included. Voice sessions maintain their own live context.

## Development

```sh
node --test test.mjs
node server.mjs
```

The same commands work on Linux and macOS for the web interface. Windows dictation and the application launcher are Windows-specific. You can provide `GEMINI_API_KEY` through a local process environment on other platforms. Do not put it in a tracked file.

- `native-bar.mjs` supplies the Windows control bar. The packaged launcher uses control.h, while the source version uses WPF.
- `windows.mjs` handles app discovery and launching. `ui/apps.js` matches commands and aliases. `actions.mjs` builds browser URLs from known hosts and encoded queries.
- `server.mjs` serves a fixed set of UI files, checks local requests and routes provider calls.
- `providers.mjs` contains the CLI adapter, Windows commands, Ollama client and Gemini Live WebSocket bridge.
- `ui/` contains the canvas animation, controls, microphone worklet and audio playback.
- `test.mjs` uses Node's test runner and a simulated Live socket. No provider calls or access to your account are needed.

### Build the Windows launcher

From the source directory, install Zig 0.13.0 and ImageMagick 7 on your build machine. Put `zig` and `magick` on PATH and run `npm run build:windows`. No npm install is required. You can also set `ZIG` to the absolute compiler path. The build script compiles `desktop.c`, `control.h` and `desktop.rc`, embeds only the listed runtime files, verifies the Windows GUI format and file contents, then writes `dist/Aether.exe` and its checksum. Signing is not included. End users do not need either build tool.

### Preview limits

This is an original implementation inspired by [ULTRON](https://github.com/TirthPatel006/ULTRON), [OpenDive](https://github.com/elreco/opendive), [Open Skydive](https://github.com/Valen-Team/open-skydive) and [Freefall](https://github.com/walidboulanouar/freefall). It does not bundle their source or assets. There is no unrestricted mouse, keyboard or shell agent, continuous screen streaming, or autonomous file editing. Gemini Live uses `gemini-live-1` over the v1beta WebSocket API. Model access and CLI compatibility can change.

Tested with Node 24 and Chromium on Linux, including simulated provider flows. Native Windows functions and real cloud sessions still need verification. See [the security notes](SECURITY.md) and [MIT license](LICENSE).
