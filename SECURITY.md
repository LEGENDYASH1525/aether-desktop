# Privacy and security

Treat this preview as a program you run on a trusted computer. Review code changes before launching. Use a standard OS account. Do not expose the local service through a proxy, tunnel or port forward.

## Boundaries

- Aether binds to IPv4 loopback on an ephemeral port. Requests must have the expected Host. API calls also require the same browser origin, JSON, and a random per-launch bearer capability. That capability begins in the launch URL fragment and is moved into the tab's session storage. Keep the launch link private. Browser extensions, malware and other processes with access to your account remain a risk.
- Start.cmd clears inherited Google API keys for its process. Voice.cmd reads a masked key in PowerShell and passes it to the local Node process. Aether uses it to authenticate a TLS WebSocket to Google. It stays in process memory for the launcher lifetime. Neither the UI nor the Git repo needs the key. No key vault or permanent storage is included. Avoid network debug logs, which may contain the WebSocket URL.
- Aether does not write a chat or audio log. Browser state, crash dumps, OS swap, provider retention, CLI diagnostics and other apps are outside this guarantee. A captured frame sent to Codex is stored in a temporary directory for the request and removed on normal completion. A crash can leave a temporary file.
- A screenshot can contain passwords and personal details. Choose the smallest useful window, inspect the preview and remove private information before capture. A basic text filter checks some common credential formats. It cannot reliably detect secrets or inspect pixels or audio.
- Live microphone audio goes to Google after you opt in. Aether requests separate approval to relay a proposed question to Codex and again to relay its answer back. Stop listening before discussing private material. A Windows launch request from Gemini returns a short status to Google.
- The Codex adapter uses the installed CLI with read-only sandboxing, ephemeral sessions, user config ignored and shell tools, apps and hooks disabled. The CLI handles its own sign-in. Read-only mode alone does not guarantee confidentiality. Use only a trusted current CLI on your PATH. Aether never evaluates a model's response as code.
- The Windows launcher accepts only an opaque ID from the current local catalog and immediately opens a single exact name or alias match. A voice recognition error or nearby speech can trigger a launch. Stop the mic when not using it. The catalog uses Windows Start entries, known installation locations and trusted local EXE or JAR files you choose via the native dialog. App names supplied by voice or text are search terms. They never become command lines. Neither the model nor the browser can register an executable by sending a path. Only choose trusted programs in the picker. Selecting a result opens it immediately. The app list and selected paths stay in local process memory. An unmatched app request can send the app name to Google in the default browser. Avoid private text in searches. Closing Aether does not close programs you already launched.
- Ollama uses a fixed local endpoint. Its configuration and the model you choose determine whether it uses remote services.

The portable EXE launches a native Win32 control bar. Running from source uses a local WPF interface in Windows PowerShell. Its input pipe receives only four state indicators (busy, pending review, motion enabled, audio level above threshold). Button events and typed app names return via the output pipe. Direct launches still use the local catalog. Codex and image submissions still require confirmation in the main window.

## Reporting a problem

Avoid publishing tokens, screenshots, session links, private prompts or unredacted logs in issues. If private vulnerability reporting is available, use GitHub's **Security** tab. Otherwise open a general issue requesting a private contact channel without exploit details. If a credential is exposed, revoke or rotate it with the issuing service promptly.


## Desktop commands

- The optional key in the portable launcher is passed to the local Node process through the process environment. The launcher clears its key buffer and removes the variable after spawning Node. It never writes the key to disk. Review the source or build locally if you do not trust an unsigned download.
- Closing uses the normal Windows UI Automation close operation for a single matching window. The program does not dismiss save prompts. Apps can have their own close behavior.
- Text input uses Windows Unicode keyboard events after a countdown. Aether checks focus, rejects control characters, and attempts to exclude password fields and terminals using Windows accessibility information. These checks are imperfect. Verify the cursor before dictating. Do not dictate passwords, secrets or payment details. Aether does not use the clipboard for typing or send an Enter key.
- Browser actions go to the Windows default browser or Chrome from a standard installation directory. Direct visits use a fixed list of HTTPS destinations. Searches send the words to Google or YouTube and may appear in browser history and synced accounts. No page content is returned. The browser receives one URL argument with shell execution disabled. Use only public search terms.
- Desktop actions are direct. A voice recognition error or nearby audio can cause an action. Stop voice when unattended. The desktop tools send a short action status back to Google, which may include the browser and site name. The active Gemini session still sends microphone audio to Google.
