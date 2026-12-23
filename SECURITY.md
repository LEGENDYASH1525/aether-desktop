# Privacy and security

Use Aether on a trusted PC as a standard Windows user. Treat the preview as experimental. Do not expose its local port through a tunnel, proxy or network service. Never post a session URL, API key, certificate, raw log or private screenshot in a bug report.

## Data leaving the PC

| Feature | What is shared |
| --- | --- |
| Local commands and practice | No model call. Browser actions contact the destination. Missing application names can become Google searches. |
| Windows dictation | Uses the installed Windows speech engine. Check your OS settings and installed language pack. |
| Gemini Live | After consent, microphone audio, typed live turns, speaking preferences and tool status go to Google. Audio-only sessions do not request display capture. |
| Live screen | After display selection and confirmation, Google receives JPEGs of the chosen view until paused or stopped. System audio is excluded. Mute affects the microphone separately. Images can reveal notifications, documents and credentials. |
| Codex | Approved questions and optional attached frames go through the configured CLI. The CLI handles its own sign-in. Returning an answer to Gemini requires another approval. |
| Ollama | Aether contacts the local service at 127.0.0.1 on port 11434. The chosen model and server configuration determine whether the service contacts another provider. |

The setup form for the packaged launcher can store the Gemini key as a generic credential under your current Windows account. A process running as that user may also be able to read it. The launcher checks readback and passes the key to its Node child through the environment. Aether removes the variable and uses a restricted environment for child processes. It does not send the key to the browser UI. Voice.cmd uses a masked prompt and a temporary process environment. Avoid sharing process dumps or network traces.

Aether keeps conversations and preferences in memory and does not create audio recordings or a chat database. A launch token stays in browser session storage. Downloading a workflow creates a plain-text JSON file with the name and steps you entered. A Codex image attachment temporarily goes to disk for the CLI request. Cleanup is attempted even if a request fails. The OS, browsers, cloud providers and other tools may retain their own records. Simple checks catch some pasted credentials but cannot identify all secrets in text, audio, images or links.

## Command boundaries

- The server binds to an ephemeral IPv4 loopback port. It checks the Host header and accepts API requests only with the expected origin, per-launch token and JSON content type. UI assets are served from an explicit list.
- The guide-only session exposes just a marker tool to the model. The server also refuses desktop command endpoints during guidance. In Review actions, the app asks before a model-proposed action or plan. Inspect the actual application, destination, text and scope. An image may contain malicious instructions. A requested action can target a window outside the shared area.
- Audio-only voice mode allows individual commands directly. Nearby voices or a recognition mistake can cause actions. Never leave a session unattended. The local API does not grant Windows admin rights or bypass OS restrictions.
- Local discovery inspects accessibility properties such as names and positions, with exclusions for some sensitive fields and programs. The scan returns coordinates and runtime IDs. Local tab handling reads browser controls and checks the hostname. These routines do not upload a list of installed apps, tab titles or the accessibility tree. A shared image can still show those details.
- A pointer activation checks available accessibility patterns, asks for local confirmation and checks again before invocation. Typing has a countdown and avoids recognized password fields and terminals. Applications can mislabel controls. Verify the focused window. Never use automation for credentials, payments, irreversible submissions or private material.
- Stop requests cancellation of the current operation and skips remaining workflow steps. It cannot undo a launch, text already typed or a web request. Check save prompts in other applications. A media toggle may change playback even if you did not intend it.
- Model output never becomes an arbitrary terminal command. The Codex adapter runs in an ephemeral read-only directory with shell execution, apps, hooks and web search disabled. Use current trusted local tools and check your own configuration.

## Distribution

Build from the reviewed allowlist. Exclude keys, recordings, workflow exports, screenshots, account files, private certificates, compiled outputs and dependency folders from source control. The packaged preview is unsigned. A SHA-256 checksum detects changes to the EXE when compared with a trusted independent value. It does not establish a publicly trusted publisher.

Report suspected vulnerabilities privately to the maintainer with a redacted description and minimal example. Rotate any credential you may have exposed.
