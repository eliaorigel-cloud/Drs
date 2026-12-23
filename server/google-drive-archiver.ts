import express, { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';

const ROOT_DIR = process.cwd();
const PUBLIC_DIR = path.resolve(ROOT_DIR, 'public');
const PUBLIC_ASSETS_DIR = path.resolve(PUBLIC_DIR, 'assets');
const DIST_DIR = path.resolve(ROOT_DIR, 'dist');
const DIST_ASSETS_DIR = path.resolve(DIST_DIR, 'assets');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const MANIFEST_PATH = path.join(DATA_DIR, 'google_drive_media_manifest.json');

const DRIVE_ARCHIVE_FOLDER_NAME = 'Axiom Cyber Media Archive';

export interface ArchivedMediaRecord {
  webPath: string; // e.g. "/assets/video-radar-intercept.mp4"
  relativeAssetPath: string; // e.g. "video-radar-intercept.mp4"
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256: string;
  driveFileId: string;
  driveFolderId: string;
  webViewLink: string;
  publicReadEnabled: boolean;
  archivedAt: string;
  archivedByEmail?: string;
}

interface DriveArchiveManifest {
  version: 1;
  folderId: string | null;
  folderName: string;
  updatedAt: string;
  items: Record<string, ArchivedMediaRecord>;
}

function loadManifest(): DriveArchiveManifest {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as DriveArchiveManifest;
      if (parsed && typeof parsed === 'object' && parsed.items) {
        return {
          version: 1,
          folderId: parsed.folderId || null,
          folderName: parsed.folderName || DRIVE_ARCHIVE_FOLDER_NAME,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          items: parsed.items
        };
      }
    }
  } catch {
    // non-fatal fallback
  }
  return {
    version: 1,
    folderId: null,
    folderName: DRIVE_ARCHIVE_FOLDER_NAME,
    updatedAt: new Date().toISOString(),
    items: {}
  };
}

let manifestCache: DriveArchiveManifest = loadManifest();

function saveManifest(manifest: DriveArchiveManifest): void {
  manifest.updatedAt = new Date().toISOString();
  manifestCache = manifest;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${MANIFEST_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf8');
  fs.renameSync(tmpPath, MANIFEST_PATH);
}

function detectMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.svg':
      return 'image/svg+xml';
    case '.mp3':
      return 'audio/mpeg';
    case '.wav':
      return 'audio/wav';
    case '.json':
      return 'application/json';
    default:
      return 'application/octet-stream';
  }
}

/**
 * Resolves a webPath like "/assets/aistudio/foo.mp4" strictly inside public/assets
 * and dist/assets to prevent path traversal.
 */
function resolveSafeAssetPaths(webPathInput: string): {
  webPath: string;
  relativeAssetPath: string;
  publicFilePath: string;
  distFilePath: string;
} | null {
  const raw = String(webPathInput || '').trim();
  if (!raw.startsWith('/assets/')) return null;
  const rel = raw.slice('/assets/'.length);
  if (!rel || rel.includes('\0') || rel.includes('\\')) return null;

  const publicFilePath = path.resolve(PUBLIC_ASSETS_DIR, rel);
  const distFilePath = path.resolve(DIST_ASSETS_DIR, rel);

  if (!publicFilePath.startsWith(PUBLIC_ASSETS_DIR + path.sep)) {
    return null;
  }
  if (!distFilePath.startsWith(DIST_ASSETS_DIR + path.sep)) {
    return null;
  }

  const normalizedRel = path.relative(PUBLIC_ASSETS_DIR, publicFilePath).split(path.sep).join('/');
  return {
    webPath: `/assets/${normalizedRel}`,
    relativeAssetPath: normalizedRel,
    publicFilePath,
    distFilePath
  };
}

function computeDirectoryBytes(dirPath: string): number {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  const stack = [dirPath];
  while (stack.length > 0) {
    const current = stack.pop()!;
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(full);
      } else if (entry.isFile()) {
        try {
          total += fs.statSync(full).size;
        } catch {
          // ignore race
        }
      }
    }
  }
  return total;
}

function scanLocalAssets(): Array<{
  webPath: string;
  relativeAssetPath: string;
  fileName: string;
  sizeBytes: number;
  mimeType: string;
}> {
  const results: Array<{
    webPath: string;
    relativeAssetPath: string;
    fileName: string;
    sizeBytes: number;
    mimeType: string;
  }> = [];

  if (!fs.existsSync(PUBLIC_ASSETS_DIR)) return results;

  const walk = (dir: string) => {
    let entries: fs.Dirent[] = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile()) {
        try {
          const st = fs.statSync(fullPath);
          const rel = path.relative(PUBLIC_ASSETS_DIR, fullPath).split(path.sep).join('/');
          results.push({
            webPath: `/assets/${rel}`,
            relativeAssetPath: rel,
            fileName: entry.name,
            sizeBytes: st.size,
            mimeType: detectMimeType(fullPath)
          });
        } catch {
          // skip unreadable file
        }
      }
    }
  };

  walk(PUBLIC_ASSETS_DIR);
  return results;
}

function extractBearerToken(req: Request): string | null {
  const header = String(req.headers.authorization || '').trim();
  if (!header.toLowerCase().startsWith('bearer ')) return null;
  const token = header.slice(7).trim();
  return token.length > 15 ? token : null;
}

async function verifyDriveTokenAndQuota(accessToken: string): Promise<{
  valid: boolean;
  email?: string;
  displayName?: string;
  storageQuota?: {
    limitBytes: number | null;
    usageBytes: number;
    usageInDriveBytes: number;
  };
  error?: string;
}> {
  const aboutRes = await fetch(
    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress),storageQuota(limit,usage,usageInDrive)',
    {
      headers: { Authorization: `Bearer ${accessToken}` }
    }
  );

  if (aboutRes.ok) {
    const data = (await aboutRes.json()) as {
      user?: { displayName?: string; emailAddress?: string };
      storageQuota?: { limit?: string; usage?: string; usageInDrive?: string };
    };
    return {
      valid: true,
      email: data.user?.emailAddress,
      displayName: data.user?.displayName,
      storageQuota: {
        limitBytes: data.storageQuota?.limit ? Number(data.storageQuota.limit) : null,
        usageBytes: Number(data.storageQuota?.usage || 0),
        usageInDriveBytes: Number(data.storageQuota?.usageInDrive || 0)
      }
    };
  }

  // Fallback tokeninfo validation
  const infoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(accessToken)}`
  );
  if (!infoRes.ok) {
    return { valid: false, error: 'Google Drive session expired or unauthorized. Please sign in again.' };
  }
  const info = (await infoRes.json()) as { email?: string; scope?: string };
  if (!info.scope || !info.scope.includes('drive')) {
    return { valid: false, error: 'Access token is missing the required Google Drive scope.' };
  }
  return {
    valid: true,
    email: info.email
  };
}

async function ensureDriveArchiveFolder(accessToken: string): Promise<string> {
  if (manifestCache.folderId) {
    const checkRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(manifestCache.folderId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (checkRes.ok) {
      const meta = (await checkRes.json()) as { id?: string; trashed?: boolean };
      if (meta.id && !meta.trashed) {
        return meta.id;
      }
    }
  }

  const q = `mimeType='application/vnd.google-apps.folder' and name='${DRIVE_ARCHIVE_FOLDER_NAME}' and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (searchRes.ok) {
    const found = (await searchRes.json()) as { files?: Array<{ id: string }> };
    if (found.files && found.files.length > 0) {
      manifestCache.folderId = found.files[0].id;
      saveManifest(manifestCache);
      return found.files[0].id;
    }
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      name: DRIVE_ARCHIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'Archived high-resolution videos and visual assets offloaded from Axiom Cyber Defense to reduce publish bundle size.'
    })
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => '');
    throw new Error(`Failed to create Google Drive archive folder (HTTP ${createRes.status}): ${errText.slice(0, 180)}`);
  }

  const created = (await createRes.json()) as { id: string };
  manifestCache.folderId = created.id;
  saveManifest(manifestCache);
  return created.id;
}

async function uploadBufferResumableToDrive(params: {
  accessToken: string;
  folderId: string;
  existingDriveFileId?: string;
  fileName: string;
  webPath: string;
  mimeType: string;
  fileBuffer: Buffer;
  sha256: string;
}): Promise<{ id: string; webViewLink: string }> {
  const { accessToken, folderId, existingDriveFileId, fileName, webPath, mimeType, fileBuffer, sha256 } = params;

  let existingValid = false;
  if (existingDriveFileId) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existingDriveFileId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (check.ok) {
      const m = (await check.json()) as { id?: string; trashed?: boolean };
      existingValid = Boolean(m.id && !m.trashed);
    }
  }

  const initUrl = existingValid
    ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingDriveFileId!)}?uploadType=resumable&fields=id,webViewLink`
    : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,webViewLink';

  const metadata = existingValid
    ? {
        name: fileName,
        appProperties: { axiomWebPath: webPath, sha256 }
      }
    : {
        name: fileName,
        parents: [folderId],
        appProperties: { axiomWebPath: webPath, sha256 }
      };

  const initRes = await fetch(initUrl, {
    method: existingValid ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
      'X-Upload-Content-Type': mimeType,
      'X-Upload-Content-Length': String(fileBuffer.length)
    },
    body: JSON.stringify(metadata)
  });

  if (!initRes.ok) {
    const errText = await initRes.text().catch(() => '');
    throw new Error(`Drive resumable upload init failed (HTTP ${initRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploadLocation = initRes.headers.get('location');
  if (!uploadLocation) {
    throw new Error('Google Drive did not return a resumable upload Location header.');
  }

  const putRes = await fetch(uploadLocation, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(fileBuffer.length)
    },
    body: new Uint8Array(fileBuffer)
  });

  if (!putRes.ok) {
    const errText = await putRes.text().catch(() => '');
    throw new Error(`Drive file upload transfer failed (HTTP ${putRes.status}): ${errText.slice(0, 200)}`);
  }

  const uploaded = (await putRes.json()) as { id: string; webViewLink?: string };
  return {
    id: uploaded.id,
    webViewLink: uploaded.webViewLink || `https://drive.google.com/file/d/${uploaded.id}/view`
  };
}

async function enablePublicReadPermission(accessToken: string, driveFileId: string): Promise<boolean> {
  const permRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}/permissions`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone'
      })
    }
  );
  return permRes.ok;
}

export const googleDriveArchiverRouter = express.Router();

// 1. GET /api/drive-archive/inventory — Full local + Google Drive archive inventory & publish size metrics
googleDriveArchiverRouter.get('/inventory', async (req: Request, res: Response) => {
  const localFiles = scanLocalAssets();
  const localMap = new Map(localFiles.map((f) => [f.webPath, f]));
  const allWebPaths = new Set<string>([
    ...localFiles.map((f) => f.webPath),
    ...Object.keys(manifestCache.items)
  ]);

  const combinedItems = Array.from(allWebPaths)
    .map((webPath) => {
      const local = localMap.get(webPath);
      const archived = manifestCache.items[webPath];
      const sizeBytes = local?.sizeBytes ?? archived?.sizeBytes ?? 0;
      const mimeType = local?.mimeType ?? archived?.mimeType ?? detectMimeType(webPath);
      const fileName = local?.fileName ?? archived?.fileName ?? path.basename(webPath);
      return {
        webPath,
        fileName,
        mimeType,
        sizeBytes,
        isLargeMedia: sizeBytes >= 500 * 1024 || mimeType.startsWith('video/'),
        localExists: Boolean(local),
        archivedToDrive: Boolean(archived?.driveFileId),
        driveFileId: archived?.driveFileId || null,
        webViewLink: archived?.webViewLink || null,
        publicReadEnabled: Boolean(archived?.publicReadEnabled),
        archivedAt: archived?.archivedAt || null
      };
    })
    .sort((a, b) => b.sizeBytes - a.sizeBytes);

  const publicDirBytes = computeDirectoryBytes(PUBLIC_DIR);
  const distDirBytes = computeDirectoryBytes(DIST_DIR);
  const prunedSavedBytes = combinedItems
    .filter((i) => !i.localExists && i.archivedToDrive)
    .reduce((sum, i) => sum + i.sizeBytes, 0);
  const archivableLocalBytes = combinedItems
    .filter((i) => i.localExists && i.isLargeMedia)
    .reduce((sum, i) => sum + i.sizeBytes, 0);

  let driveSession: {
    authenticated: boolean;
    email?: string;
    displayName?: string;
    storageQuota?: {
      limitBytes: number | null;
      usageBytes: number;
      usageInDriveBytes: number;
    };
  } = { authenticated: false };

  const token = extractBearerToken(req);
  if (token) {
    const check = await verifyDriveTokenAndQuota(token).catch(() => ({ valid: false }));
    if (check.valid && 'email' in check) {
      driveSession = {
        authenticated: true,
        email: check.email,
        displayName: check.displayName,
        storageQuota: check.storageQuota
      };
    }
  }

  res.json({
    ok: true,
    archiveFolderName: manifestCache.folderName,
    archiveFolderId: manifestCache.folderId,
    archiveFolderUrl: manifestCache.folderId
      ? `https://drive.google.com/drive/folders/${manifestCache.folderId}`
      : null,
    driveSession,
    bundleMetrics: {
      publicDirBytes,
      distDirBytes,
      combinedPublicAndDistBytes: publicDirBytes + distDirBytes,
      archivableLocalBytes,
      prunedSavedBytes,
      totalTrackedAssets: combinedItems.length,
      archivedCount: combinedItems.filter((i) => i.archivedToDrive).length,
      prunedLocalCount: combinedItems.filter((i) => !i.localExists && i.archivedToDrive).length
    },
    items: combinedItems
  });
});

// 2. POST /api/drive-archive/archive-file — Uploads a local asset to Google Drive ("Axiom Cyber Media Archive")
googleDriveArchiverRouter.post('/archive-file', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Google Drive sign-in required.' });
    return;
  }

  if (req.body?.confirmedByUser !== true) {
    res.status(400).json({
      ok: false,
      error: 'Explicit user confirmation is required before uploading or modifying files on Google Drive.'
    });
    return;
  }

  const safePaths = resolveSafeAssetPaths(req.body?.webPath);
  if (!safePaths) {
    res.status(400).json({ ok: false, error: 'Invalid asset path. Must start with /assets/.' });
    return;
  }

  if (!fs.existsSync(safePaths.publicFilePath)) {
    res.status(404).json({ ok: false, error: `Local file not found on disk: ${safePaths.webPath}` });
    return;
  }

  const authCheck = await verifyDriveTokenAndQuota(token);
  if (!authCheck.valid) {
    res.status(401).json({ ok: false, error: authCheck.error || 'Invalid Google Drive access token.' });
    return;
  }

  try {
    const folderId = await ensureDriveArchiveFolder(token);
    const fileBuffer = fs.readFileSync(safePaths.publicFilePath);
    const sha256 = crypto.createHash('sha256').update(fileBuffer).digest('hex');
    const mimeType = detectMimeType(safePaths.publicFilePath);
    const fileName = path.basename(safePaths.publicFilePath);
    const existing = manifestCache.items[safePaths.webPath];

    const uploaded = await uploadBufferResumableToDrive({
      accessToken: token,
      folderId,
      existingDriveFileId: existing?.driveFileId,
      fileName,
      webPath: safePaths.webPath,
      mimeType,
      fileBuffer,
      sha256
    });

    const makePublic = req.body?.enablePublishedPlayback !== false;
    let publicReadEnabled = false;
    if (makePublic) {
      publicReadEnabled = await enablePublicReadPermission(token, uploaded.id);
    }

    const record: ArchivedMediaRecord = {
      webPath: safePaths.webPath,
      relativeAssetPath: safePaths.relativeAssetPath,
      fileName,
      mimeType,
      sizeBytes: fileBuffer.length,
      sha256,
      driveFileId: uploaded.id,
      driveFolderId: folderId,
      webViewLink: uploaded.webViewLink,
      publicReadEnabled,
      archivedAt: new Date().toISOString(),
      archivedByEmail: authCheck.email
    };

    manifestCache.items[safePaths.webPath] = record;
    saveManifest(manifestCache);

    res.json({
      ok: true,
      record
    });
  } catch (err: unknown) {
    res.status(502).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Google Drive upload failed.'
    });
  }
});

// 3. POST /api/drive-archive/prune-local — Removes local copies ONLY after verifying Drive backup exists
googleDriveArchiverRouter.post('/prune-local', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Google Drive sign-in required to verify backup before local removal.' });
    return;
  }

  if (req.body?.confirmedByUser !== true) {
    res.status(400).json({
      ok: false,
      error: 'Explicit user confirmation is required before removing local media copies.'
    });
    return;
  }

  const webPaths: string[] = Array.isArray(req.body?.webPaths) ? req.body.webPaths : [];
  if (webPaths.length === 0) {
    res.status(400).json({ ok: false, error: 'No asset paths specified for local pruning.' });
    return;
  }

  const pruned: string[] = [];
  const skipped: Array<{ webPath: string; reason: string }> = [];
  let bytesFreedPublic = 0;
  let bytesFreedDist = 0;

  for (const rawPath of webPaths) {
    const safe = resolveSafeAssetPaths(rawPath);
    if (!safe) {
      skipped.push({ webPath: String(rawPath), reason: 'Invalid asset path' });
      continue;
    }

    const archived = manifestCache.items[safe.webPath];
    if (!archived?.driveFileId) {
      skipped.push({
        webPath: safe.webPath,
        reason: 'Not archived to Google Drive yet — refusing to delete unarchived local file.'
      });
      continue;
    }

    // Live safety verification on Google Drive before deleting local copy
    const verifyRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(archived.driveFileId)}?fields=id,size,trashed`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!verifyRes.ok) {
      skipped.push({
        webPath: safe.webPath,
        reason: `Could not verify backup on Google Drive (HTTP ${verifyRes.status}).`
      });
      continue;
    }
    const driveMeta = (await verifyRes.json()) as { id?: string; trashed?: boolean };
    if (!driveMeta.id || driveMeta.trashed) {
      skipped.push({
        webPath: safe.webPath,
        reason: 'Google Drive copy is missing or in Trash — refusing to delete local file.'
      });
      continue;
    }

    if (fs.existsSync(safe.publicFilePath)) {
      try {
        bytesFreedPublic += fs.statSync(safe.publicFilePath).size;
        fs.unlinkSync(safe.publicFilePath);
      } catch (e: unknown) {
        skipped.push({
          webPath: safe.webPath,
          reason: e instanceof Error ? e.message : 'Failed to unlink public asset'
        });
        continue;
      }
    }

    if (fs.existsSync(safe.distFilePath)) {
      try {
        bytesFreedDist += fs.statSync(safe.distFilePath).size;
        fs.unlinkSync(safe.distFilePath);
      } catch {
        // non-fatal dist cleanup
      }
    }

    pruned.push(safe.webPath);
  }

  res.json({
    ok: true,
    prunedCount: pruned.length,
    pruned,
    skipped,
    bytesFreedPublic,
    bytesFreedDist,
    totalBytesFreed: bytesFreedPublic + bytesFreedDist
  });
});

// 4. POST /api/drive-archive/restore-local — Downloads archived media from Google Drive back into public/assets
googleDriveArchiverRouter.post('/restore-local', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Google Drive sign-in required to restore archived files.' });
    return;
  }

  if (req.body?.confirmedByUser !== true) {
    res.status(400).json({ ok: false, error: 'Explicit user confirmation is required before restoring local files.' });
    return;
  }

  const safe = resolveSafeAssetPaths(req.body?.webPath);
  if (!safe) {
    res.status(400).json({ ok: false, error: 'Invalid asset path.' });
    return;
  }

  const archived = manifestCache.items[safe.webPath];
  if (!archived?.driveFileId) {
    res.status(404).json({ ok: false, error: 'No Google Drive archive record found for this asset.' });
    return;
  }

  const dlRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(archived.driveFileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${token}` } }
  );

  if (!dlRes.ok) {
    res.status(502).json({
      ok: false,
      error: `Failed to download archived file from Google Drive (HTTP ${dlRes.status}).`
    });
    return;
  }

  const arrayBuf = await dlRes.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  const targetDir = path.dirname(safe.publicFilePath);
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  fs.writeFileSync(safe.publicFilePath, buf);

  res.json({
    ok: true,
    webPath: safe.webPath,
    restoredBytes: buf.length
  });
});

// 5. POST /api/drive-archive/delete-drive-copy — Deletes archived copy from Google Drive (only when confirmed & local copy exists)
googleDriveArchiverRouter.post('/delete-drive-copy', async (req: Request, res: Response) => {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ ok: false, error: 'Google Drive sign-in required.' });
    return;
  }

  if (req.body?.confirmedByUser !== true) {
    res.status(400).json({
      ok: false,
      error: 'Explicit user confirmation is required before deleting a file from Google Drive.'
    });
    return;
  }

  const safe = resolveSafeAssetPaths(req.body?.webPath);
  if (!safe) {
    res.status(400).json({ ok: false, error: 'Invalid asset path.' });
    return;
  }

  const archived = manifestCache.items[safe.webPath];
  if (!archived?.driveFileId) {
    res.status(404).json({ ok: false, error: 'Asset is not in the Google Drive archive manifest.' });
    return;
  }

  if (!fs.existsSync(safe.publicFilePath)) {
    res.status(409).json({
      ok: false,
      error: 'Local copy has been pruned. Restore the file locally first before deleting its Google Drive backup.'
    });
    return;
  }

  const delRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(archived.driveFileId)}`,
    {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` }
    }
  );

  if (!delRes.ok && delRes.status !== 404) {
    res.status(502).json({
      ok: false,
      error: `Failed to delete file from Google Drive (HTTP ${delRes.status}).`
    });
    return;
  }

  delete manifestCache.items[safe.webPath];
  saveManifest(manifestCache);

  res.json({
    ok: true,
    removedWebPath: safe.webPath
  });
});

/**
 * Transparent /assets/* Streaming Middleware:
 * When a large video or image has been archived to Google Drive and pruned locally
 * to reduce publish bundle size, this middleware streams it seamlessly from Google Drive
 * (supporting HTTP Range requests for HTML5 <video> playback) so every existing
 * "/assets/..." URL in the app continues working with zero broken links.
 */
const DEDUPLICATED_LEGACY_VIDEO_ALIASES: Record<string, string> = {
  '/assets/video-settings-grid.mp4': '/assets/axiom-emblem-flagship.mp4',
  '/assets/video-vault-ledger.mp4': '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Glowing_emblem_pulses_with_digit__20261027092305_9ad8daba.mp4':
    '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Portal_activation_begins_bot_hunt_20261027095828.mp4':
    '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Robotic_spiders_hunt_in_serverroom_20261027094125.mp4':
    '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Shield_logo_pulsing_cyan_energy_20261027085052.mp4':
    '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Shield_logo_with_digital_hieroglyphs_20261027092636.mp4':
    '/assets/axiom-emblem-flagship.mp4',
  '/assets/aistudio/Robotic_spiders_hunt_in_serverroom_20261027094125_3b6a105b.mp4':
    '/assets/video-radar-intercept.mp4'
};

export async function driveArchivedAssetMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }

  let decodedPath = req.path;
  try {
    decodedPath = decodeURIComponent(req.path);
  } catch {
    // keep raw path
  }

  const requestedWebPath = decodedPath.startsWith('/assets/') ? decodedPath : `/assets${decodedPath}`;
  const aliasedWebPath = DEDUPLICATED_LEGACY_VIDEO_ALIASES[requestedWebPath] || requestedWebPath;
  const isAliased = aliasedWebPath !== requestedWebPath;

  const safe = resolveSafeAssetPaths(aliasedWebPath);
  if (!safe) {
    next();
    return;
  }

  // If this was a legacy alias and the canonical file exists locally, serve it directly
  if (isAliased) {
    if (fs.existsSync(safe.publicFilePath)) {
      res.sendFile(safe.publicFilePath);
      return;
    }
    if (fs.existsSync(safe.distFilePath)) {
      res.sendFile(safe.distFilePath);
      return;
    }
  } else if (fs.existsSync(safe.publicFilePath) || fs.existsSync(safe.distFilePath)) {
    // Canonical local file exists on disk — let Vite / express.static serve it directly
    next();
    return;
  }

  const archived = manifestCache.items[safe.webPath];
  if (!archived?.driveFileId) {
    next();
    return;
  }

  const upstreamHeaders: Record<string, string> = {};
  if (typeof req.headers.range === 'string') {
    upstreamHeaders.Range = req.headers.range;
  }

  const bearer = extractBearerToken(req);
  const upstreamUrl = bearer
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(archived.driveFileId)}?alt=media`
    : `https://drive.usercontent.google.com/download?id=${encodeURIComponent(archived.driveFileId)}&export=download&confirm=t`;

  if (bearer) {
    upstreamHeaders.Authorization = `Bearer ${bearer}`;
  }

  try {
    const upstream = await fetch(upstreamUrl, {
      method: req.method,
      headers: upstreamHeaders,
      redirect: 'follow'
    });

    if (!upstream.ok && upstream.status !== 206) {
      next();
      return;
    }

    res.status(upstream.status);
    res.setHeader('Content-Type', archived.mimeType || upstream.headers.get('content-type') || 'application/octet-stream');
    res.setHeader('Accept-Ranges', upstream.headers.get('accept-ranges') || 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Axiom-Storage-Tier', 'GOOGLE_DRIVE_ULTRA_ARCHIVE');

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    const contentRange = upstream.headers.get('content-range');
    if (contentRange) {
      res.setHeader('Content-Range', contentRange);
    }

    if (req.method === 'HEAD' || !upstream.body) {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstream.body as unknown as import('stream/web').ReadableStream);
    nodeStream.on('error', () => {
      if (!res.headersSent) res.status(502).end();
      else res.end();
    });
    nodeStream.pipe(res);
  } catch {
    next();
  }
}
