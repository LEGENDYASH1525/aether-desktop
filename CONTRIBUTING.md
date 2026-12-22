# Contributing to Aether Desktop

Start with a small change you can demonstrate. A useful first contribution is a reproducible Windows bug report, a clearer setup step or a test for an ambiguous app name.

## Try the local tools

Fork the repository, clone your fork and create a branch from the latest main. Open the project directory in a terminal with Node.js 24 or newer.

```sh
node --version
node --test test.mjs
node server.mjs
```

No npm install, cloud account or API key is needed for these steps. Try **system info** and **set a timer for 1 minute**. Stop the server with Ctrl+C. On Windows you can also use [Start.cmd](Start.cmd). See the [README](README.md) for browser and microphone requirements.

## Pick the right place to change

| Task | Files to start with | Check |
| --- | --- | --- |
| App matching | ui/apps.js and test.mjs | A unique alias resolves and ambiguous names require a choice. |
| Voice handling | providers.mjs and ui/voice.js | Use the simulated socket to test cancellation without live audio. |
| Floating controls | native-bar.mjs and control.h | Try the source bar and packaged bar separately on Windows. |

## Submit a pull request

1. Describe the problem and link a related issue if available. Discuss large changes before implementing them.
2. Include a regression test for a bug when practical. Keep cloud calls and real desktop actions out of automated tests.
3. Run the suite again. List the OS, commands and manual checks you tried. Mark anything you could not verify.
4. Review the staged diff with `git diff --cached`. This repository ignores new paths by default. Use `git check-ignore -v path/to/file` and add narrow exceptions for reviewed files. Include any new runtime assets in the build list and server routes as needed.
5. Open a pull request against main. Explain any change to permissions or data sent to providers. Use redacted examples and keep private launch URLs, keys and personal data out of GitHub.

For sensitive reports follow [SECURITY.md](SECURITY.md#reporting-a-problem).
