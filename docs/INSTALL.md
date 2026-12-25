# Installing RythMe

**English** · [Bahasa Indonesia](INSTALL.id.md)

For 64-bit Windows 10 and 11.

1. **[Download RythMe-Setup.exe](https://github.com/juztmuzan/RythMe/releases/latest/download/RythMe-Setup.exe)** (about 196 MB).
2. Open the file and choose a language.
3. Follow the steps. The suggested folder is fine.

## Why Windows warns you

RythMe is not signed. A signature is a paid certificate that tells Windows who made a program, and this free project does not have one. Windows therefore says it does not know the app. That is a different message from "this is a virus".

Only go on if you got the file from the [Releases page of this project](https://github.com/juztmuzan/RythMe/releases). You can also [check the file](#check-the-file) first.

### Your browser holds the download back

Edge or Chrome may say that the file *isn't commonly downloaded*.

1. Open the list of downloads and find `RythMe-Setup.exe`.
2. Open the menu next to it (**…** or **⋮**) and choose **Keep**.
3. If Edge asks again, choose **Show more → Keep anyway**.

### "Windows protected your PC"

This is SmartScreen.

1. Click **More info**.
2. Click **Run anyway**.

### Windows blocks it and there is no "Run anyway"

This is Smart App Control, which some Windows 11 PCs have switched on. It blocks unsigned apps, and [Microsoft offers no exception for a single app](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003).

**Our advice: leave it on** and wait for a signed version of RythMe. It protects you from every unknown program, not only this one.

If you still want RythMe, the only way is to switch Smart App Control off for the whole PC. Know this first:

- Every other unsigned program can then run too, harmful ones included. Microsoft Defender keeps working.
- With recent Windows updates you can switch it on again. On an older version, or with optional diagnostic data turned off, that takes a reset of Windows.
- Once it is on again, it may block RythMe again.
- On a PC from work or school, ask the people who manage it.

The switch is in **Windows Security → App & browser control → Smart App Control settings**.

### Your antivirus names a virus

Do not install the file. Delete it, download it again from the Releases page and [check it](#check-the-file). If the message comes back, [open an issue](https://github.com/juztmuzan/RythMe/issues) with the name it shows.

## Check the file

Each release lists a SHA-256 code. If your file has the same code, it is exactly the file that was published here. Open PowerShell in the folder with the download and run:

```powershell
Get-FileHash .\RythMe-Setup.exe
```

The same code means the download is complete and unchanged. It does not prove that a program is safe; the source code is here for anyone who wants to look.

## Updating and removing

- **Update:** download the newest installer and run it. Your library and settings stay.
- **Remove:** **Windows Settings → Apps → Installed apps → RythMe → Uninstall**. Your library stays in `%APPDATA%\RythMe`; delete that folder too if you want everything gone.
