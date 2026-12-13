// Rapunzel Angellica backend
// - Serves the dashboard (public/index.html)
// - Verifies Google sign-in and only lets ALLOWED_EMAILS in
// - Gives the browser short-lived SAS links to upload to / view files in Azure Blob Storage
// - Keeps the folder activity log in the same storage account, so it syncs across devices
const express = require("express");
const crypto = require("crypto");
const path = require("path");
const { OAuth2Client } = require("google-auth-library");
const { DefaultAzureCredential } = require("@azure/identity");
const {
  BlobServiceClient, generateBlobSASQueryParameters, BlobSASPermissions, SASProtocol
} = require("@azure/storage-blob");

const PORT = process.env.PORT || 8080;
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const ALLOWED = (process.env.ALLOWED_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const ACCOUNT = process.env.STORAGE_ACCOUNT || "";
const CONTAINER = process.env.STORAGE_CONTAINER || "media";
const SECRET = process.env.SESSION_SECRET || "";
const SESSION_DAYS = 30;
const MAX_UPLOAD = 5000 * 1024 * 1024; // single-request blob upload limit (5000 MiB)
const CLOUD = !!(CLIENT_ID && ALLOWED.length && ACCOUNT && SECRET);

const FOLDERS = { photos: "Photos", videos: "Long Hair Videos" };
const ACTIONS = ["Opened", "Upload", "Deleted"];

const app = express();
app.set("trust proxy", true);
app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

/* ---------------- Sessions (signed cookie) ---------------- */
const b64 = s => Buffer.from(s).toString("base64url");
const sign = data => crypto.createHmac("sha256", SECRET).update(data).digest("base64url");
function makeSession(user) {
  const body = b64(JSON.stringify({ ...user, exp: Date.now() + SESSION_DAYS * 864e5 }));
  return body + "." + sign(body);
}
function readSession(req) {
  const m = /(?:^|;\s*)ra_session=([^;]+)/.exec(req.headers.cookie || "");
  if (!m) return null;
  const [body, sig] = m[1].split(".");
  if (!body || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString());
    if (s.exp < Date.now() || !ALLOWED.includes(s.email)) return null;
    return s;
  } catch { return null; }
}
function setCookie(res, value, maxAgeSec) {
  res.setHeader("Set-Cookie",
    `ra_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}` + (res.req.secure ? "; Secure" : ""));
}
function requireUser(req, res, next) {
  const u = CLOUD && readSession(req);
  if (!u) return res.status(401).json({ error: "Please sign in again." });
  req.user = u; next();
}

/* ---------------- Blob storage ---------------- */
let blobs, container, keyCache = null;
if (CLOUD) {
  blobs = new BlobServiceClient(`https://${ACCOUNT}.blob.core.windows.net`, new DefaultAzureCredential());
  container = blobs.getContainerClient(CONTAINER);
}
async function delegationKey() {
  // A user delegation key lets us sign SAS links with the app's managed identity (no storage keys).
  if (!keyCache || keyCache.expires - Date.now() < 2 * 3600e3) {
    const start = new Date(Date.now() - 5 * 60e3), expires = new Date(Date.now() + 12 * 3600e3);
    keyCache = { key: await blobs.getUserDelegationKey(start, expires), expires: expires.getTime() };
  }
  return keyCache.key;
}
async function sasUrl(blobName, perms, minutes) {
  const sas = generateBlobSASQueryParameters({
    containerName: CONTAINER, blobName,
    permissions: BlobSASPermissions.parse(perms),
    startsOn: new Date(Date.now() - 5 * 60e3),
    expiresOn: new Date(Date.now() + minutes * 60e3),
    protocol: SASProtocol.Https
  }, await delegationKey(), ACCOUNT).toString();
  return `${container.getBlobClient(blobName).url}?${sas}`;
}
const logBlob = d => `log/${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}.jsonl`;
async function appendLog(folder, action, by) {
  const client = container.getAppendBlobClient(logBlob(new Date()));
  await client.createIfNotExists({ blobHTTPHeaders: { blobContentType: "application/x-ndjson" } });
  const line = JSON.stringify({ folder, action, at: Date.now(), by }) + "\n";
  await client.appendBlock(line, Buffer.byteLength(line));
}

/* ---------------- API ---------------- */
const wrap = fn => (req, res) => fn(req, res).catch(err => {
  console.error(err);
  res.status(500).json({ error: "Something went wrong. Please try again." });
});

app.get("/api/config", (req, res) => res.json({ cloud: CLOUD, clientId: CLIENT_ID }));

const google = new OAuth2Client(CLIENT_ID);
app.post("/api/login", wrap(async (req, res) => {
  if (!CLOUD) return res.status(503).json({ error: "Cloud storage is not configured." });
  let p;
  try {
    p = (await google.verifyIdToken({ idToken: String(req.body.credential || ""), audience: CLIENT_ID })).getPayload();
  } catch { return res.status(401).json({ error: "Google sign-in could not be verified." }); }
  const email = (p.email || "").toLowerCase();
  if (!p.email_verified || !ALLOWED.includes(email)) {
    return res.status(403).json({ error: `${p.email} is not allowed to open this dashboard.` });
  }
  const user = { email, name: p.name || email, picture: p.picture || "" };
  setCookie(res, makeSession(user), SESSION_DAYS * 86400);
  res.json(user);
}));

app.post("/api/logout", (req, res) => { setCookie(res, "", 0); res.json({ ok: true }); });

app.get("/api/me", requireUser, (req, res) => {
  const { email, name, picture } = req.user; res.json({ email, name, picture });
});

app.get("/api/files", requireUser, wrap(async (req, res) => {
  const out = [];
  for (const slug of Object.keys(FOLDERS)) {
    for await (const b of container.listBlobsFlat({ prefix: slug + "/", includeMetadata: true })) {
      const meta = b.metadata || {};
      out.push({
        id: b.name,
        folder: FOLDERS[slug],
        name: meta.name ? decodeURIComponent(meta.name) : b.name.split("/").pop(),
        type: b.properties.contentType || "",
        size: b.properties.contentLength,
        at: Number(meta.uploadedat) || b.properties.createdOn?.getTime() || 0,
        url: await sasUrl(b.name, "r", 60)
      });
    }
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(out);
}));

app.post("/api/upload-url", requireUser, wrap(async (req, res) => {
  const name = String(req.body.name || "file").slice(0, 200);
  const type = String(req.body.type || "");
  const size = Number(req.body.size) || 0;
  const slug = type.startsWith("image/") ? "photos" : type.startsWith("video/") ? "videos" : null;
  if (!slug) return res.status(400).json({ error: "Only photos and videos can be uploaded." });
  if (size > MAX_UPLOAD) return res.status(400).json({ error: "Files must be smaller than 5 GB." });
  const ext = (/\.([a-z0-9]{1,8})$/i.exec(name) || [, "bin"])[1].toLowerCase();
  const blobName = `${slug}/${crypto.randomUUID()}.${ext}`;
  res.json({
    url: await sasUrl(blobName, "cw", 30),
    folder: FOLDERS[slug],
    headers: {
      "x-ms-blob-type": "BlockBlob",
      "x-ms-blob-content-type": type,
      "x-ms-meta-name": encodeURIComponent(name),
      "x-ms-meta-uploadedat": String(Date.now()),
      "x-ms-meta-uploadedby": encodeURIComponent(req.user.email)
    }
  });
}));

app.delete("/api/files", requireUser, wrap(async (req, res) => {
  const id = String(req.query.id || "");
  const m = /^(photos|videos)\/[0-9a-f-]{36}\.[a-z0-9]{1,8}$/.exec(id);
  if (!m) return res.status(400).json({ error: "Unknown file." });
  await container.getBlobClient(id).deleteIfExists();
  await appendLog(FOLDERS[m[1]], "Deleted", req.user.email);
  res.json({ ok: true });
}));

app.get("/api/log", requireUser, wrap(async (req, res) => {
  const out = [], now = new Date();
  for (let i = 12; i >= 0; i--) {
    const client = container.getBlobClient(logBlob(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
    if (!(await client.exists())) continue;
    const text = (await client.downloadToBuffer()).toString();
    for (const line of text.split("\n")) {
      if (!line) continue;
      try { const { folder, action, at } = JSON.parse(line); out.push({ folder, action, at }); } catch {}
    }
  }
  res.setHeader("Cache-Control", "no-store");
  res.json(out);
}));

app.post("/api/log", requireUser, wrap(async (req, res) => {
  const { folder, action } = req.body || {};
  if (!Object.values(FOLDERS).includes(folder) || !ACTIONS.includes(action)) {
    return res.status(400).json({ error: "Bad activity entry." });
  }
  await appendLog(folder, action, req.user.email);
  res.json({ ok: true });
}));

app.use("/api", (req, res) => res.status(404).json({ error: "Not found" }));

/* ---------------- Dashboard page ---------------- */
app.use(express.static(path.join(__dirname, "public"), {
  setHeaders: res => res.setHeader("Cache-Control", "no-cache")
}));

app.listen(PORT, () => console.log(`Rapunzel Angellica on port ${PORT} (cloud storage: ${CLOUD ? "on" : "off"})`));
