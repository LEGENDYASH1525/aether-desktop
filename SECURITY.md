# Privacy and security

Treat this preview as a program you run on a trusted computer. Review code changes before launching. Use a standard OS account. Do not expose the local service through a proxy, tunnel or port forward.

## Boundaries

- Aether binds to IPv4 loopback on an ephemeral port. Requests must have the expected Host. API calls also require the same browser origin, JSON, and a random per-launch bearer capability. That capability begins in the launch URL fragment and is moved into the tab's session storage. Keep the launch link private. Browser extensions, malware and other processes with access to your account remain a risk.
- Start.cmd clears inherited Google API keys for its process. Voice.cmd reads a masked key in PowerShell and passes it to the local Node process. Aether uses it to authenticate a TLS WebSocket to Google. It stays in process memory for the launcher lifetime. Neither the UI nor the Git repo needs the key. No key vault or permanent storage is included. Avoid network debug logs, which may contain the WebSocket URL.
- Aether does not write a chat or audio log. Browser state, crash dumps, OS swap, provider retention, CLI diagnostics and other apps are outside this guarantee. A captured frame sent to Codex is stored in a temporary directory for the request and removed on normal completion. A crash can leave a temporary file.
- A screenshot can contain passwords and personal details. Choose the smallest useful window, inspect the preview and remove private information before capture. A basic text filter checks some common credential formats. It cannot reliably detect secrets or inspect pixels or audio.
- Live microphone audio goes to Google after you opt in. Aether requests separate approval to relay a proposed question to Codex and again to relay its answer back. Stop listening before discussing private material. A Windows launch request from Gemini returns a short status to Google.
- The Codex adapter uses the installed CLI with read-only sandboxing, ephemeral sessions, user config ignored and shell tools, apps and hooks disabled. The CLI handles its own sign-in. Read-only mode alone does not guarantee confidentiality. Use only a trusted current CLI on your PATH. Aether never evaluates a model's response as code.
- The Windows launcher accepts only an opaque ID from the current local catalog and requires confirmation in the UI. The catalog uses Windows Start entries, known installation locations and trusted local EXE or JAR files you choose via the native dialog. App names supplied by voice or text are search terms. They never become command lines. Neither the model nor the browser can register an executable by sending a path. Always check the app and target before approving, since a Start entry or file can itself be unsafe. The app list and selected paths stay in local process memory. The floating input requests local app launches only. Closing Aether does not close programs you already launched.
- Ollama uses a fixed local endpoint. Its configuration and the model you choose determine whether it uses remote services.

## Reporting a problem

Avoid publishing tokens, screenshots, session links, private prompts or unredacted logs in issues. If private vulnerability reporting is available, use GitHub's **Security** tab. Otherwise open a general issue requesting a private contact channel without exploit details. If a credential is exposed, revoke or rotate it with the issuing service promptly.
