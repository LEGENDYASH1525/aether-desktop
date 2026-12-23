# Aether 0.3.5 verification

## Repeatable checks

Run `node --test test.mjs` on Node.js 24 or later. The suite tests command routing, domain and app matching, local API permissions, provider events, workflow validation, cancellation and marker encoding. The Gemini socket and desktop dispatch are simulated.

For an optional interface test, use a development environment with Python 3.10+, the Playwright Python package and its Chromium browser. Run `python qa/browser.py` from the source folder. Set `CHROMIUM_PATH` to use an existing compatible Chromium executable. The test starts a temporary server, uses a synthetic display, microphone and responses, and checks the main window, practice controls, workflows, screen sharing, pause, mute, review and stop. It does not need your API key.

Build with `node build-windows.mjs` after installing the tools in the README. The builder checks for x64 Windows GUI output and compares the embedded files with the listed runtime assets. To check the extracted EXE in PowerShell, run `Get-FileHash .\Aether.exe -Algorithm SHA256`. Compare the result with the release digest.

## Windows checks before wider distribution

These checks require a real Windows session. The Linux cross-build and simulated browser tests cannot verify them.

1. Extract to a new folder. Use local mode first. Confirm the startup screen, main window and floating bar appear at 100% and 150% display scaling.
2. Try the silent controls player. In the app, type `Demonstrate mouse movement`. The overlay should move without taking over the hardware cursor. Check the three speed choices and Esc.
3. Use a blank Notepad document. Review `Open Notepad then wait 2 seconds then type Hello`. Select the document during the countdown. Confirm that Enter is never pressed. Repeat and press Stop during the wait.
4. In a disposable browser window, keep two ordinary tabs open. Try `Show numbers`, `Point to 2`, a confirmed click on a harmless control, `Next tab` and `Scroll down`. Move the target before confirming and verify that the action is blocked. Check that expired numbers require a fresh scan.
5. With a second tab open, try `Close youtube.com`. Verify that other tabs survive. Repeat with only that site in the window. The last tab should remain. Use only test windows with no unsaved work for bulk close tests.
6. Save a temporary test value in a separate Windows test account. Restart to check credential reuse. Use Key Settings to forget it. Keep real secrets out of issue reports.
7. Only with an eligible account and approval for possible usage charges, check Gemini audio and a harmless shared window. Decline one request, then approve one harmless action. Check that guide mode cannot act. Test Pause screen and Mute mic independently. End from the browser sharing control and verify that capture stops. Repeat with a network interruption.
8. Test Codex and Ollama only with your configured accounts and models. Verify that declining either half of the Codex voice handoff leaves the declined content out of the next request.

## Voice checks for 0.3.5

The Node suite exercises 16 kHz worklet frames, startup buffering, ordered delivery under load, explicit backpressure, no replay on ambiguous transport failure, mute boundaries, cancellation, queue limits, screen priority and speech settings. Browser checks use synthetic media. No real PC latency or transcription accuracy can be inferred from these checks.

On Windows, verify the local mic test responds to speech and the microphone indicator turns off after Done. In an authorized Live test, try one short command during connection after mic access. Then try one with a deliberate pause in Relaxed mode. Confirm that a muted mic sends no new speech and that Finish turn keeps the session open. Compare the time from your final word to the tool action for several runs with and without screen sharing. Do not use destructive commands.
