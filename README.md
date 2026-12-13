# 👑 Rapunzel Angellica Dashboard

A media dashboard with Google sign-in, two folders, uploads that sync across devices through **Azure Blob Storage**, an activity graph and Day / Night mode.

## 🔗 Live site
**https://rapunzel-angellica.gentleflower-8fa845a5.uksouth.azurecontainerapps.io/**

Hosted on Azure Container Apps in the **UK South** region (resource group `rg-rapunzel-angellica`). Only the Google accounts in the allow-list can sign in.

## Features
- **Google login page.** Only allowed Google accounts can open the library. **Preview without login** opens a this-device-only version.
- **Two folders:** 🖼️ **Photos** and 🎬 **Long Hair Videos**.
- **Browse / drag & drop upload.** Images go into Photos and videos into Long Hair Videos automatically, with a progress bar.
- **☁️ Sync across devices.** Signed-in uploads go to Azure Blob Storage. Every device you sign in on sees the same photos, videos and activity. The dashboard re-checks every 30 seconds and whenever you come back to the tab.
- **Move to Azure button.** It appears if photos or videos were saved on a device before cloud sync existed, and moves them up to Azure.
- **Folder activity graph:** opens, uploads and deletes per folder, by **Time** (hour), **Date** (last 14 days) or **Month** (last 12 months). Photos are red bars, Long Hair Videos green bars, and a blue line shows the total.
- **Recent activity table** with the folder name, date, time and month.
- **Day / Night mode** switch and a **Colours (hex)** panel for the dashboard and graph colours.

## How it works
```
Browser (public/index.html)
   │  Google sign-in → POST /api/login (server checks the Google token + allow-list, sets a session cookie)
   │  GET /api/files, /api/log, POST /api/upload-url, /api/log, DELETE /api/files
   ▼
server.js (Node.js on Azure Container Apps, managed identity)
   │  issues short-lived SAS links (view: 60 min, upload: 30 min) signed with a user delegation key
   ▼
Azure Blob Storage  rapunzelang00751 / container "media" (private, no shared keys)
   photos/<id>.<ext>     videos/<id>.<ext>     log/<yyyy-mm>.jsonl
```
Photos and videos go straight from the browser to Blob Storage. The server only hands out the links. The storage account allows no public access and no account keys. The app reaches it with its managed identity (role: *Storage Blob Data Contributor*).

### App settings (Container App environment variables)
| Name | Purpose |
|---|---|
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID (public) |
| `ALLOWED_EMAILS` | Comma-separated Google accounts allowed to sign in |
| `STORAGE_ACCOUNT` | Storage account name (`rapunzelang00751`) |
| `STORAGE_CONTAINER` | Blob container (`media`) |
| `SESSION_SECRET` | Random secret that signs session cookies, stored as a Container App secret |

To change who can sign in:
```powershell
az containerapp update -n rapunzel-angellica -g rg-rapunzel-angellica --set-env-vars "ALLOWED_EMAILS=first@gmail.com,second@gmail.com"
```

## Deploy changes
Build the image in Azure Container Registry, then roll it out. This keeps the app settings above.
```powershell
az acr build -r ca88c8e0b11facr -t rapunzel-angellica:<new-tag> .
az containerapp update -n rapunzel-angellica -g rg-rapunzel-angellica --image ca88c8e0b11facr.azurecr.io/rapunzel-angellica:<new-tag>
```

## Run it locally
`serve.ps1` serves just the page at http://localhost:8765, without the backend. Files then stay in that browser only (this-device mode).
```powershell
powershell -ExecutionPolicy Bypass -File .\serve.ps1
```
To run the full app with cloud sync locally, install Node.js 20+, sign in with `az login` (your account needs *Storage Blob Data Contributor* on the storage account), set the environment variables above, then run `npm install` and `npm start` (it listens on port 8080).

## Google sign-in setup (one time)
1. In Google Cloud Console → APIs & Services → Credentials, create an **OAuth Client ID** of type *Web application*.
2. Under **Authorized JavaScript origins**, add the live site `https://rapunzel-angellica.gentleflower-8fa845a5.uksouth.azurecontainerapps.io` and `http://localhost:8765`.
3. Put the Client ID in `GOOGLE_CLIENT_ID`: the app setting above for cloud mode, or the top of the script in `public/index.html` for local mode. A Client ID is public by design; never put a client *secret* in the code.
