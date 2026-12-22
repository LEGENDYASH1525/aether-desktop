# Windows preview release checklist

## Current verification

The maintainer confirmed native Windows testing. All 19 automated tests passed on Linux with Node.js 24. The automated voice tests use a simulated connection. Live cloud sessions remain unconfirmed.

## For each new release

Copy this checklist into the release review. Record the commit, Windows version, Node version, browser and tester results. Mark each check passed, failed or untested. Keep untested features visible in the release notes.

## Prepare a candidate

- [ ] Compare the version in package.json, README.md and desktop.rc with the proposed tag.
- [ ] Start from a clean checkout of that commit. Confirm the Windows and Linux test jobs pass. The tests simulate voice calls and cannot verify a working microphone.
- [ ] Follow the [build instructions](README.md#build-the-windows-launcher) and run `npm run build:windows`. Keep the executable and checksum from the same build.

## Verify on Windows x64

Use a standard account with Node.js 24+ and a supported browser. Use test text and a disposable empty document.

- [ ] Launch Start.cmd and then test Aether.exe separately with the key field blank. Confirm system info and a short timer work.
- [ ] Open the floating bar, drag it, launch Notepad and close the bar. Check both the source and packaged versions.
- [ ] Try **Type hello** and cancel during the countdown. Repeat with Notepad focused. Verify only the requested text appears and Enter is never pressed.
- [ ] Try closing one matching window. Confirm Aether leaves any save dialog for the user.
- [ ] Check microphone denial and Stop. For optional live tests use eligible accounts and non-sensitive sample data. Confirm declining a Codex handoff cancels it and sharing the answer back requires a separate decision.
- [ ] Close Aether and check that the microphone and floating controls stop.

## Review the candidate files

Run in PowerShell from the repository root. Repeat in the download directory after fetching the candidate files, omitting the first line.

```powershell
Set-Location dist
$expected = ((Get-Content .\SHA256SUMS.txt -Raw).Trim() -split '\s+')[0]
$actual = (Get-FileHash .\Aether.exe -Algorithm SHA256).Hash
if ($actual -ne $expected) { throw 'Aether.exe checksum mismatch' }
```

- [ ] Prepare release notes with changes, known issues, tested configurations, Node and browser requirements, and the unsigned launcher notice.
- [ ] Review Aether.exe and SHA256SUMS.txt as the intended attachments. Exclude local settings, logs, recordings and credentials.
- [ ] Obtain maintainer approval before tagging or publishing. After publication, verify the download and link it from the README.
