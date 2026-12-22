<p align="center"><img src="ui/mark.svg" alt="" width="64"></p>

# Aether Desktop

A Windows-first desktop companion with a reactive light field, local commands and optional AI connections. Early preview **0.1.0** • MIT • zero npm runtime dependencies

Ask a question by voice, check the exact text before it goes to Codex, and decide whether Gemini can read the answer aloud. You can also use Aether offline for simple tasks.

## Try it on Windows

1. Install [Node.js 24 LTS or newer](https://nodejs.org/). Use a current version of Edge, Chrome or Brave.
2. [Download the source ZIP](https://github.com/LEGENDYASH1525/aether-desktop/archive/refs/heads/main.zip) and extract it. Review the launcher and source before running them.
3. Double-click **Start.cmd** in the extracted folder. Leave the console open. No API key, npm install or admin rights are required for local commands.
4. Try **set a timer for 5 minutes**, **system info**, **open Notepad** or **what time is it?**. Open the top menu to switch providers.

The launcher opens a Chromium app window backed by a service on your own computer. If the window does not open, run `node server.mjs --no-open` and open the private link from the terminal on that machine. Never share that link. Close the console to shut down. This is a source release, without a signed installer.

## Choose how to use it

| Mode | Setup | What happens |
| --- | --- | --- |
| Local tools | Start.cmd | Timers, date, memory summary, and approved launches of Calculator, Notepad or Paint on Windows. A command parser handles a small English vocabulary. |
| Windows dictation | Microphone → Windows dictation | Uses System.Speech with an installed recognition language and default microphone. Dictate one phrase, then edit and send it. |
| Ollama | Run [Ollama](https://ollama.com/) with a downloaded model. Choose Local tools → Ollama. | Aether queries the server at `127.0.0.1:11434`. Use a local vision model for images. Check your Ollama cloud settings. |
| Codex | Install the [official CLI](https://developers.openai.com/codex/cli/), run `codex login` outside the app, then restart Aether. | Review the prompt before it goes to Codex. Each question gets its own temporary working directory and read-only CLI session. No automatic project edits. |
| Gemini Live | Run **Voice.cmd** instead of Start.cmd and enter your own Gemini API key in the hidden local prompt. Select the microphone → Gemini Live → Connect. | Audio streams to Google for up to 15 minutes. Ask for a coding answer or ask to open one of the supported Windows apps. Each tool request needs approval. |

Online services may use a subscription allowance or incur charges. You need eligible accounts and service access. Keep keys out of chat, issues and source files. Aether never asks for your GitHub token.

### How to try the voice handoff

1. With Codex configured and a Gemini Live session running, say “Ask Codex to write a JavaScript function that converts seconds to minutes.”
2. Review Gemini’s proposed question. Declining keeps it out of Codex.
3. If you approve, the text reply appears in Aether. A separate prompt lets you send the displayed excerpt to Google for a spoken summary. You can decline and keep reading locally.
4. Press **Esc** or **Stop** to end the session. The microphone stays active during confirmations until you stop it. Use headphones and avoid private conversations.

### Screen and controls

- **Capture screen** uses the browser picker for one frame. Capture stops immediately afterward. Select Codex or Ollama, enter a question, and review the JPEG preview before sending. Remove it with the × button to discard it.
- **Space** opens voice options outside text fields. **Ctrl+K** opens tools. **Shift+Enter** adds a line. **Esc** stops the active request. Cancel timers separately.
- The volume icon uses a local English speech synthesis voice if installed. The compact view uses Document Picture-in-Picture on supported browsers. Settings include three colors and a motion switch.
- History lives in memory until you reload or clear it. Only the current prompt and attachment are submitted for typed questions. Earlier messages are not automatically included. Voice sessions maintain their own live context.

## Development

```sh
node --test test.mjs
node server.mjs
```

The same commands work on Linux and macOS for the web interface. Windows dictation and the application launcher are Windows-specific. You can provide `GEMINI_API_KEY` through a local process environment on other platforms. Do not put it in a tracked file.

- `server.mjs` serves a fixed set of UI files, checks local requests and routes provider calls.
- `providers.mjs` contains the CLI adapter, Windows commands, Ollama client and Gemini Live WebSocket bridge.
- `ui/` contains the canvas animation, controls, microphone worklet and audio playback.
- `test.mjs` uses Node's test runner and a simulated Live socket. No provider calls or access to your account are needed.

### Preview limits

This is an original implementation inspired by [ULTRON](https://github.com/TirthPatel006/ULTRON), [OpenDive](https://github.com/elreco/opendive), [Open Skydive](https://github.com/Valen-Team/open-skydive) and [Freefall](https://github.com/walidboulanouar/freefall). It does not bundle their source or assets. There is no unrestricted mouse, keyboard or shell agent, continuous screen streaming, or autonomous file editing. Gemini Live uses `gemini-live-1` over the v1beta WebSocket API. Model access and CLI compatibility can change.

Tested with Node 24 and Chromium on Linux, including simulated provider flows. Native Windows functions and real cloud sessions still need verification. See [the security notes](SECURITY.md) and [MIT license](LICENSE).
