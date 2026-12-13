# 👑 Rapunzel Angellica Dashboard

A single-page media dashboard with Google sign-in, two folders, uploads, an activity graph and Day / Night mode.

## Features
- **Google login page.** Sign in with a Google account, or use **Preview without login**.
- **Two folders:** 🖼️ **Photos** and 🎬 **Long Hair Videos**.
- **Browse / drag & drop upload.** Images go into Photos and videos into Long Hair Videos automatically, with a progress bar and a "Synced" message.
- **Folder activity graph:** opens and uploads per folder, by **Time** (hour), **Date** (last 14 days) or **Month** (last 12 months). Photos are red bars, Long Hair Videos green bars, and a blue line shows the total.
- **Recent activity table** with the folder name, date, time and month.
- **Day / Night mode** switch.
- **Colours (hex) panel** to change the dashboard and graph colours with hex codes, saved separately for each mode.

## Run it locally
Google sign-in needs the page served from `http://localhost`, not opened as a file.

```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```
Then open http://localhost:8765

## Google sign-in setup (one time)
1. In Google Cloud Console → APIs & Services → Credentials, create an **OAuth Client ID** of type *Web application*.
2. Under **Authorized JavaScript origins**, add `http://localhost:8765`, plus your website address if you host it.
3. Paste the Client ID on the login page, or set `GOOGLE_CLIENT_ID` at the top of the script in `index.html`.

## Where files are stored
Uploaded photos and videos are kept **only in your browser** (IndexedDB) on the device you used. They are never uploaded to GitHub or any server.
