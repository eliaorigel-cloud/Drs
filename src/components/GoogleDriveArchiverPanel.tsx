import React, { useCallback, useEffect, useState } from 'react';
import { User } from '@firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  Download,
  ExternalLink,
  HardDrive,
  Loader2,
  LogOut,
  RefreshCw,
  Scissors,
  Trash2,
  UploadCloud
} from 'lucide-react';
import {
  clearDriveAccessToken,
  getDriveAccessToken,
  googleDriveSignIn,
  googleDriveSignOut,
  initDriveAuth
} from '../services/googleDriveAuth';

interface InventoryAssetItem {
  webPath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  isLargeMedia: boolean;
  localExists: boolean;
  archivedToDrive: boolean;
  driveFileId: string | null;
  webViewLink: string | null;
  publicReadEnabled: boolean;
  archivedAt: string | null;
}

interface InventoryResponse {
  ok: boolean;
  archiveFolderName: string;
  archiveFolderId: string | null;
  archiveFolderUrl: string | null;
  driveSession: {
    authenticated: boolean;
    email?: string;
    displayName?: string;
    storageQuota?: {
      limitBytes: number | null;
      usageBytes: number;
      usageInDriveBytes: number;
    };
  };
  bundleMetrics: {
    publicDirBytes: number;
    distDirBytes: number;
    combinedPublicAndDistBytes: number;
    archivableLocalBytes: number;
    prunedSavedBytes: number;
    totalTrackedAssets: number;
    archivedCount: number;
    prunedLocalCount: number;
  };
  items: InventoryAssetItem[];
}

type PendingConfirmation =
  | {
      kind: 'ARCHIVE_UPLOAD';
      items: InventoryAssetItem[];
      enablePublishedPlayback: boolean;
    }
  | {
      kind: 'PRUNE_LOCAL';
      items: InventoryAssetItem[];
    }
  | {
      kind: 'RESTORE_LOCAL';
      item: InventoryAssetItem;
    }
  | {
      kind: 'DELETE_DRIVE_COPY';
      item: InventoryAssetItem;
    };

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 2 ? 2 : 0)} ${units[idx]}`;
}

export const GoogleDriveArchiverPanel: React.FC<{ onArchiveStateChanged?: () => void }> = ({
  onArchiveStateChanged
}) => {
  const [needsAuth, setNeedsAuth] = useState<boolean>(true);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState<boolean>(false);
  const [inventory, setInventory] = useState<InventoryResponse | null>(null);
  const [loadingInventory, setLoadingInventory] = useState<boolean>(false);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [enablePublishedPlayback, setEnablePublishedPlayback] = useState<boolean>(true);
  const [onlyLargeFiles, setOnlyLargeFiles] = useState<boolean>(true);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [busyStatus, setBusyStatus] = useState<string | null>(null);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadInventory = useCallback(async () => {
    setLoadingInventory(true);
    try {
      const token = getDriveAccessToken();
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/drive-archive/inventory', { headers });
      const data = (await res.json()) as InventoryResponse;
      if (data.ok) {
        setInventory(data);
        if (token && !data.driveSession.authenticated) {
          clearDriveAccessToken();
          setNeedsAuth(true);
        }
      }
    } catch {
      setBannerMessage({ type: 'error', text: 'Could not load local and Google Drive media inventory.' });
    } finally {
      setLoadingInventory(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (authedUser) => {
        setUser(authedUser);
        setNeedsAuth(false);
      },
      () => {
        setUser(null);
        setNeedsAuth(true);
      }
    );
    void loadInventory();
    return () => unsubscribe();
  }, [loadInventory]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setBannerMessage(null);
    try {
      const result = await googleDriveSignIn();
      if (result) {
        setUser(result.user);
        setNeedsAuth(false);
        await loadInventory();
      }
    } catch (err: unknown) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Google sign-in was cancelled or blocked by popup settings.'
      });
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await googleDriveSignOut();
    setUser(null);
    setNeedsAuth(true);
    await loadInventory();
  };

  const toggleSelect = (webPath: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(webPath)) next.delete(webPath);
      else next.add(webPath);
      return next;
    });
  };

  const items = inventory?.items || [];
  const displayedItems = onlyLargeFiles ? items.filter((i) => i.isLargeMedia) : items;

  const selectPreset = (mode: 'UNARCHIVED_VIDEOS' | 'ALL_LARGE_LOCAL' | 'ARCHIVED_LOCAL_TO_SLIM' | 'CLEAR') => {
    if (mode === 'CLEAR') {
      setSelectedPaths(new Set());
      return;
    }
    const matching = items.filter((item) => {
      if (mode === 'UNARCHIVED_VIDEOS') {
        return item.localExists && !item.archivedToDrive && item.mimeType.startsWith('video/');
      }
      if (mode === 'ALL_LARGE_LOCAL') {
        return item.localExists && !item.archivedToDrive && item.isLargeMedia;
      }
      return item.localExists && item.archivedToDrive;
    });
    setSelectedPaths(new Set(matching.map((m) => m.webPath)));
  };

  const selectedItems = items.filter((i) => selectedPaths.has(i.webPath));
  const selectedLocalUploadable = selectedItems.filter((i) => i.localExists);
  const selectedPrunable = selectedItems.filter((i) => i.localExists && i.archivedToDrive);

  const ensureAuthenticatedOrPrompt = (): string | null => {
    const token = getDriveAccessToken();
    if (!token) {
      setNeedsAuth(true);
      setBannerMessage({
        type: 'error',
        text: 'Please sign in with Google first to connect your Google Drive storage.'
      });
      return null;
    }
    return token;
  };

  const executeConfirmedOperation = async () => {
    if (!pendingConfirm) return;
    const op = pendingConfirm;
    setPendingConfirm(null);
    setBannerMessage(null);

    const token = ensureAuthenticatedOrPrompt();
    if (!token) return;

    try {
      if (op.kind === 'ARCHIVE_UPLOAD') {
        let uploadedCount = 0;
        let uploadedBytes = 0;
        for (let idx = 0; idx < op.items.length; idx++) {
          const item = op.items[idx];
          setBusyStatus(
            `Uploading ${idx + 1} of ${op.items.length} to Google Drive: ${item.fileName} (${formatBytes(item.sizeBytes)})...`
          );
          const res = await fetch('/api/drive-archive/archive-file', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify({
              webPath: item.webPath,
              enablePublishedPlayback: op.enablePublishedPlayback,
              confirmedByUser: true
            })
          });
          if (res.status === 401) {
            clearDriveAccessToken();
            setNeedsAuth(true);
            throw new Error('Google Drive session expired. Please sign in again.');
          }
          const body = (await res.json()) as { ok: boolean; error?: string };
          if (!res.ok || !body.ok) {
            throw new Error(body.error || `Failed uploading ${item.fileName}`);
          }
          uploadedCount++;
          uploadedBytes += item.sizeBytes;
        }
        setBannerMessage({
          type: 'success',
          text: `Archived ${uploadedCount} file(s) (${formatBytes(uploadedBytes)}) to Google Drive folder "${inventory?.archiveFolderName || 'Axiom Cyber Media Archive'}". You can now click "Remove Local Copies to Slim Bundle" to free that space for publishing.`
        });
      } else if (op.kind === 'PRUNE_LOCAL') {
        setBusyStatus(`Verifying Google Drive backups and removing ${op.items.length} local file(s)...`);
        const res = await fetch('/api/drive-archive/prune-local', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            webPaths: op.items.map((i) => i.webPath),
            confirmedByUser: true
          })
        });
        if (res.status === 401) {
          clearDriveAccessToken();
          setNeedsAuth(true);
          throw new Error('Google Drive session expired. Please sign in again.');
        }
        const body = (await res.json()) as {
          ok: boolean;
          prunedCount?: number;
          bytesFreedPublic?: number;
          totalBytesFreed?: number;
          error?: string;
        };
        if (!res.ok || !body.ok) {
          throw new Error(body.error || 'Local pruning failed.');
        }
        setSelectedPaths(new Set());
        setBannerMessage({
          type: 'success',
          text: `Removed ${body.prunedCount || 0} local media copies — reduced publish bundle by ${formatBytes(body.bytesFreedPublic || 0)} (${formatBytes(body.totalBytesFreed || 0)} total including dist cache). Videos continue streaming seamlessly from Google Drive!`
        });
      } else if (op.kind === 'RESTORE_LOCAL') {
        setBusyStatus(`Restoring ${op.item.fileName} from Google Drive to local assets...`);
        const res = await fetch('/api/drive-archive/restore-local', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            webPath: op.item.webPath,
            confirmedByUser: true
          })
        });
        const body = (await res.json()) as { ok: boolean; restoredBytes?: number; error?: string };
        if (!res.ok || !body.ok) {
          throw new Error(body.error || 'Restore failed.');
        }
        setBannerMessage({
          type: 'success',
          text: `Restored ${op.item.fileName} (${formatBytes(body.restoredBytes || 0)}) back into local public/assets.`
        });
      } else if (op.kind === 'DELETE_DRIVE_COPY') {
        setBusyStatus(`Deleting archived copy of ${op.item.fileName} from Google Drive...`);
        const res = await fetch('/api/drive-archive/delete-drive-copy', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            webPath: op.item.webPath,
            confirmedByUser: true
          })
        });
        const body = (await res.json()) as { ok: boolean; error?: string };
        if (!res.ok || !body.ok) {
          throw new Error(body.error || 'Failed to delete Drive archive copy.');
        }
        setBannerMessage({
          type: 'success',
          text: `Deleted Google Drive archive copy for ${op.item.fileName} (local copy remains intact).`
        });
      }

      await loadInventory();
      if (onArchiveStateChanged) onArchiveStateChanged();
    } catch (err: unknown) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Operation failed.'
      });
    } finally {
      setBusyStatus(null);
    }
  };

  const quota = inventory?.driveSession?.storageQuota;

  return (
    <section className="rounded-2xl border border-cyan-500/50 bg-slate-900/95 p-4 sm:p-5 shadow-[0_0_30px_rgba(6,182,212,0.14)] space-y-4">
      {/* Top Header & Google Sign-In */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-800 pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Cloud className="w-5 h-5 text-cyan-400" />
            <h3 className="text-sm sm:text-base font-black text-white uppercase tracking-wider">
              Google Drive Ultra Media Archiver (Slim App for Publishing)
            </h3>
            <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold">
              PUBLISH SIZE REDUCER
            </span>
          </div>
          <p className="text-xs text-slate-300 max-w-3xl">
            Archive your heavy 10–12 MB motion videos and high-res artwork into your Google Drive storage, then remove the local copies to shrink your app bundle from ~151 MB down to under 15 MB while keeping every video streaming smoothly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {needsAuth ? (
            <button
              type="button"
              onClick={handleSignIn}
              disabled={isSigningIn}
              className="bg-white hover:bg-slate-100 active:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg px-4 py-2 font-sans text-xs sm:text-sm font-medium shadow-sm flex items-center gap-2.5 cursor-pointer disabled:opacity-60 transition-colors"
            >
              <svg
                version="1.1"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 48 48"
                className="w-4 h-4 block shrink-0"
              >
                <path
                  fill="#EA4335"
                  d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                />
                <path
                  fill="#4285F4"
                  d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                />
                <path
                  fill="#FBBC05"
                  d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                />
                <path
                  fill="#34A853"
                  d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                />
                <path fill="none" d="M0 0h48v48H0z" />
              </svg>
              <span>{isSigningIn ? 'Connecting...' : 'Sign in with Google'}</span>
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="px-3 py-1.5 rounded-lg bg-emerald-950/70 border border-emerald-500/40 text-[11px] text-emerald-200">
                <div className="font-bold">{inventory?.driveSession?.email || user?.email || 'Google Drive Connected'}</div>
                {quota && (
                  <div className="text-[10px] text-emerald-300/80">
                    Drive Quota: {formatBytes(quota.usageBytes)} used
                    {quota.limitBytes ? ` of ${formatBytes(quota.limitBytes)}` : ' (Unlimited / Ultra)'}
                  </div>
                )}
              </div>
              {inventory?.archiveFolderUrl && (
                <a
                  href={inventory.archiveFolderUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 text-[11px] font-bold flex items-center gap-1"
                >
                  <span>Drive Folder</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={handleSignOut}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => void loadInventory()}
            disabled={loadingInventory || Boolean(busyStatus)}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 cursor-pointer disabled:opacity-50"
            title="Refresh Bundle Size Metrics"
          >
            <RefreshCw className={`w-4 h-4 ${loadingInventory ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Bundle Size & Publish Savings Cards */}
      {inventory && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase font-bold">Current Public Bundle</div>
            <div className="text-lg font-black text-white mt-0.5">
              {formatBytes(inventory.bundleMetrics.publicDirBytes)}
            </div>
            <div className="text-[10px] text-cyan-400 mt-0.5">
              {formatBytes(inventory.bundleMetrics.archivableLocalBytes)} archivable large media
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase font-bold">Build Output (dist/)</div>
            <div className="text-lg font-black text-sky-300 mt-0.5">
              {formatBytes(inventory.bundleMetrics.distDirBytes)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              Auto-slimmed when local copies are pruned
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/90 border border-slate-800 p-3">
            <div className="text-[10px] text-slate-400 uppercase font-bold">Archived on Google Drive</div>
            <div className="text-lg font-black text-emerald-400 mt-0.5">
              {inventory.bundleMetrics.archivedCount} / {inventory.bundleMetrics.totalTrackedAssets} files
            </div>
            <div className="text-[10px] text-emerald-300/80 mt-0.5">
              Folder: {inventory.archiveFolderName}
            </div>
          </div>

          <div className="rounded-xl bg-slate-950/90 border border-emerald-500/30 p-3">
            <div className="text-[10px] text-emerald-300 uppercase font-bold">Publish Space Saved</div>
            <div className="text-lg font-black text-emerald-300 mt-0.5">
              {formatBytes(inventory.bundleMetrics.prunedSavedBytes)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {inventory.bundleMetrics.prunedLocalCount} heavy files streaming from Drive
            </div>
          </div>
        </div>
      )}

      {/* Status / Progress / Banner */}
      {busyStatus && (
        <div className="rounded-xl bg-cyan-950/80 border border-cyan-400/60 px-4 py-3 flex items-center gap-3 text-xs text-cyan-200">
          <Loader2 className="w-4 h-4 animate-spin text-cyan-300 shrink-0" />
          <span className="font-bold">{busyStatus}</span>
        </div>
      )}

      {bannerMessage && (
        <div
          className={`rounded-xl px-4 py-3 text-xs flex items-start justify-between gap-3 border ${
            bannerMessage.type === 'success'
              ? 'bg-emerald-950/80 border-emerald-500/50 text-emerald-200'
              : 'bg-rose-950/80 border-rose-500/50 text-rose-200'
          }`}
        >
          <span>{bannerMessage.text}</span>
          <button
            type="button"
            onClick={() => setBannerMessage(null)}
            className="text-[10px] underline opacity-80 hover:opacity-100 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Action Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950/80 border border-slate-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => selectPreset('UNARCHIVED_VIDEOS')}
            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold cursor-pointer"
          >
            Select Unarchived Videos
          </button>
          <button
            type="button"
            onClick={() => selectPreset('ALL_LARGE_LOCAL')}
            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-[10px] font-bold cursor-pointer"
          >
            Select All Large (&ge;500 KB)
          </button>
          <button
            type="button"
            onClick={() => selectPreset('ARCHIVED_LOCAL_TO_SLIM')}
            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-emerald-500/40 text-emerald-300 text-[10px] font-bold cursor-pointer"
          >
            Select Archived Ready to Slim
          </button>
          {selectedPaths.size > 0 && (
            <button
              type="button"
              onClick={() => selectPreset('CLEAR')}
              className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-400 text-[10px] cursor-pointer"
            >
              Clear ({selectedPaths.size})
            </button>
          )}
          <label className="flex items-center gap-1.5 text-[10px] text-slate-300 ml-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyLargeFiles}
              onChange={(e) => setOnlyLargeFiles(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Show large files only (&ge;500 KB)</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-[10px] text-cyan-200 cursor-pointer mr-1">
            <input
              type="checkbox"
              checked={enablePublishedPlayback}
              onChange={(e) => setEnablePublishedPlayback(e.target.checked)}
              className="accent-cyan-400"
            />
            <span>Enable public web playback link</span>
          </label>

          <button
            type="button"
            disabled={selectedLocalUploadable.length === 0 || Boolean(busyStatus)}
            onClick={() => {
              if (!ensureAuthenticatedOrPrompt()) return;
              setPendingConfirm({
                kind: 'ARCHIVE_UPLOAD',
                items: selectedLocalUploadable,
                enablePublishedPlayback
              });
            }}
            className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-black text-[11px] flex items-center gap-1.5 cursor-pointer"
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>
              1. Archive to Drive ({selectedLocalUploadable.length})
            </span>
          </button>

          <button
            type="button"
            disabled={selectedPrunable.length === 0 || Boolean(busyStatus)}
            onClick={() => {
              if (!ensureAuthenticatedOrPrompt()) return;
              setPendingConfirm({
                kind: 'PRUNE_LOCAL',
                items: selectedPrunable
              });
            }}
            className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-black text-[11px] flex items-center gap-1.5 cursor-pointer"
          >
            <Scissors className="w-3.5 h-3.5" />
            <span>
              2. Remove Local Copies to Slim Bundle ({selectedPrunable.length})
            </span>
          </button>
        </div>
      </div>

      {/* File Table */}
      <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-800 bg-slate-950/90">
        <table className="w-full text-left border-collapse text-[11px]">
          <thead className="sticky top-0 bg-slate-900 text-slate-300 border-b border-slate-800">
            <tr>
              <th className="p-2.5 w-8"></th>
              <th className="p-2.5">Asset File</th>
              <th className="p-2.5">Size</th>
              <th className="p-2.5">Local Bundle</th>
              <th className="p-2.5">Google Drive Status</th>
              <th className="p-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {displayedItems.map((item) => {
              const checked = selectedPaths.has(item.webPath);
              return (
                <tr key={item.webPath} className="hover:bg-slate-900/70">
                  <td className="p-2.5">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(item.webPath)}
                      className="accent-cyan-400 cursor-pointer"
                    />
                  </td>
                  <td className="p-2.5">
                    <div className="font-bold text-white truncate max-w-xs sm:max-w-md" title={item.webPath}>
                      {item.fileName}
                    </div>
                    <div className="text-[10px] text-slate-500 truncate max-w-xs sm:max-w-md">
                      {item.webPath}
                    </div>
                  </td>
                  <td className="p-2.5 font-bold text-cyan-300 whitespace-nowrap">
                    {formatBytes(item.sizeBytes)}
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    {item.localExists ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950/80 text-amber-300 border border-amber-500/40 text-[10px]">
                        <HardDrive className="w-3 h-3" />
                        <span>On Disk</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-500/40 text-[10px]">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>Slimmed (0 B local)</span>
                      </span>
                    )}
                  </td>
                  <td className="p-2.5 whitespace-nowrap">
                    {item.archivedToDrive ? (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-950 text-cyan-200 border border-cyan-500/40 text-[10px]">
                          <Cloud className="w-3 h-3" />
                          <span>Archived</span>
                        </span>
                        {item.webViewLink && (
                          <a
                            href={item.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-cyan-400 hover:text-cyan-200"
                            title="View file in Google Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-[10px] text-slate-500">Not archived yet</span>
                    )}
                  </td>
                  <td className="p-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {!item.localExists && item.archivedToDrive && (
                        <button
                          type="button"
                          disabled={Boolean(busyStatus)}
                          onClick={() => {
                            if (!ensureAuthenticatedOrPrompt()) return;
                            setPendingConfirm({ kind: 'RESTORE_LOCAL', item });
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          title="Restore local copy from Google Drive"
                        >
                          <Download className="w-3 h-3" />
                          <span>Restore</span>
                        </button>
                      )}
                      {item.localExists && item.archivedToDrive && (
                        <button
                          type="button"
                          disabled={Boolean(busyStatus)}
                          onClick={() => {
                            if (!ensureAuthenticatedOrPrompt()) return;
                            setPendingConfirm({ kind: 'DELETE_DRIVE_COPY', item });
                          }}
                          className="p-1 rounded bg-slate-800 hover:bg-rose-950 border border-slate-700 hover:border-rose-500/50 text-slate-400 hover:text-rose-300 cursor-pointer"
                          title="Delete archived copy from Google Drive"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {displayedItems.length === 0 && (
              <tr>
                <td colSpan={6} className="p-6 text-center text-slate-400 text-xs">
                  No matching media files found.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Explicit User Confirmation Modal (Required for all Workspace Drive & Local mutations) */}
      {pendingConfirm && (
        <div
          onClick={() => setPendingConfirm(null)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-lg w-full rounded-2xl bg-slate-950 border border-cyan-500/60 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h4 className="text-sm font-black text-white uppercase">
                  {pendingConfirm.kind === 'ARCHIVE_UPLOAD' &&
                    `Upload ${pendingConfirm.items.length} File(s) to Google Drive?`}
                  {pendingConfirm.kind === 'PRUNE_LOCAL' &&
                    `Remove ${pendingConfirm.items.length} Local File Copy/Copies to Shrink App?`}
                  {pendingConfirm.kind === 'RESTORE_LOCAL' &&
                    `Restore "${pendingConfirm.item.fileName}" to Local App Storage?`}
                  {pendingConfirm.kind === 'DELETE_DRIVE_COPY' &&
                    `Delete "${pendingConfirm.item.fileName}" from Google Drive?`}
                </h4>

                {pendingConfirm.kind === 'ARCHIVE_UPLOAD' && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    This will upload{' '}
                    <span className="font-bold text-cyan-300">
                      {pendingConfirm.items.length} file(s) (
                      {formatBytes(pendingConfirm.items.reduce((s, i) => s + i.sizeBytes, 0))})
                    </span>{' '}
                    into your Google Drive folder{' '}
                    <span className="font-bold text-white">&quot;Axiom Cyber Media Archive&quot;</span>
                    {pendingConfirm.enablePublishedPlayback
                      ? ' and enable read-only link playback so published visitors can stream the archived media.'
                      : ' with private Drive access only.'}
                  </p>
                )}

                {pendingConfirm.kind === 'PRUNE_LOCAL' && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Each file will first be verified on Google Drive, and then{' '}
                    <span className="font-bold text-emerald-300">
                      {formatBytes(pendingConfirm.items.reduce((s, i) => s + i.sizeBytes, 0))}
                    </span>{' '}
                    of local copies will be removed from <code className="text-cyan-300">public/assets</code> (and{' '}
                    <code className="text-cyan-300">dist/assets</code>) to shrink your app for publishing. You can restore them anytime.
                  </p>
                )}

                {pendingConfirm.kind === 'RESTORE_LOCAL' && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    This will download{' '}
                    <span className="font-bold text-cyan-300">
                      {pendingConfirm.item.fileName} ({formatBytes(pendingConfirm.item.sizeBytes)})
                    </span>{' '}
                    from Google Drive back into local <code className="text-cyan-300">public/assets</code>.
                  </p>
                )}

                {pendingConfirm.kind === 'DELETE_DRIVE_COPY' && (
                  <p className="text-xs text-slate-300 leading-relaxed">
                    This will permanently delete the archived copy of{' '}
                    <span className="font-bold text-rose-300">{pendingConfirm.item.fileName}</span> from your Google Drive folder. Your local copy on disk will remain untouched.
                  </p>
                )}
              </div>
            </div>

            {('items' in pendingConfirm ? pendingConfirm.items : [pendingConfirm.item]).length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-lg bg-slate-900 border border-slate-800 p-2.5 text-[11px] text-slate-300 space-y-1">
                {('items' in pendingConfirm ? pendingConfirm.items : [pendingConfirm.item]).map((it) => (
                  <div key={it.webPath} className="flex items-center justify-between gap-2">
                    <span className="truncate">{it.fileName}</span>
                    <span className="text-cyan-400 shrink-0">{formatBytes(it.sizeBytes)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedOperation()}
                className={`px-4 py-1.5 rounded-lg text-xs font-black cursor-pointer ${
                  pendingConfirm.kind === 'DELETE_DRIVE_COPY'
                    ? 'bg-rose-500 hover:bg-rose-400 text-white'
                    : pendingConfirm.kind === 'PRUNE_LOCAL'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                }`}
              >
                {pendingConfirm.kind === 'ARCHIVE_UPLOAD' && 'Confirm Upload to Google Drive'}
                {pendingConfirm.kind === 'PRUNE_LOCAL' && 'Confirm Remove Local Copies'}
                {pendingConfirm.kind === 'RESTORE_LOCAL' && 'Confirm Restore'}
                {pendingConfirm.kind === 'DELETE_DRIVE_COPY' && 'Delete from Google Drive'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
