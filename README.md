# 👑 Rapunzel Angellica Dashboard

A single-page media dashboard with Google sign-in, two folders, uploads, an activity graph and Day / Night mode.

## 🔗 Live site
**https://rapunzel-angellica.gentleflower-8fa845a5.uksouth.azurecontainerapps.io/**

Hosted on Azure Container Apps in the **UK South** region (resource group `rg-rapunzel-angellica`). Use **Preview without login** until Google sign-in is set up for this address (see below).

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

## Deploy to Azure Container Apps
The `Dockerfile` serves `index.html` with nginx on port 80. To build it in Azure and deploy it (UK South):

```powershell
az group create -n rg-rapunzel-angellica -l uksouth
az containerapp up --name rapunzel-angellica --resource-group rg-rapunzel-angellica --location uksouth --environment rapunzel-angellica-env --source . --ingress external --target-port 80
```
Run the same `az containerapp up` command again to deploy changes.

## Google sign-in setup (one time)
1. In Google Cloud Console → APIs & Services → Credentials, create an **OAuth Client ID** of type *Web application*.
2. Under **Authorized JavaScript origins**, add `http://localhost:8765` and the live site `https://rapunzel-angellica.gentleflower-8fa845a5.uksouth.azurecontainerapps.io`.
3. Set the Client ID in `GOOGLE_CLIENT_ID` at the top of the script in `index.html`. It is already set for this project's live site. A Client ID is public by design; never put a client *secret* in this file.

## Where files are stored
Uploaded photos and videos are kept **only in your browser** (IndexedDB) on the device you used. They are never uploaded to GitHub or any server.
