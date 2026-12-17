import React, { useEffect, useRef, useState } from 'react';
import { api, apiErrorMessage } from '../api/client.js';
import { Paperclip, Upload, Download, Trash2, FileText, Image as ImageIcon, Loader2, Eye } from 'lucide-react';
import { confirmDialog, notify } from './ui/dialogs.js';

interface AttachmentItem {
  id: string;
  entityType: string;
  entityId: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  uploadedById?: string;
  createdAt: string;
}

interface AttachmentVaultProps {
  entityType: 'ASSET' | 'TICKET' | 'MAINTENANCE' | 'LICENSE';
  entityId: string;
  title?: string;
  readOnly?: boolean;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AttachmentVault: React.FC<AttachmentVaultProps> = ({
  entityType,
  entityId,
  title = 'Attached Documents & Photos',
  readOnly = false,
}) => {
  const [items, setItems] = useState<AttachmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadAttachments = async () => {
    if (!entityId) return;
    setLoading(true);
    try {
      const res = await api.get(`/attachments/${entityType}/${entityId}`);
      setItems(res.data?.data || []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAttachments();
  }, [entityType, entityId]);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      await api.post(`/attachments/${entityType}/${entityId}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      await loadAttachments();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to upload file'));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleFetchFile = async (att: AttachmentItem, inline: boolean) => {
    try {
      const res = await api.get(`/attachments/file/${att.id}${inline ? '?inline=true' : ''}`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: att.mimeType || 'application/octet-stream' });
      const url = window.URL.createObjectURL(blob);
      if (inline) {
        window.open(url, '_blank', 'noopener,noreferrer');
        setTimeout(() => window.URL.revokeObjectURL(url), 60_000);
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = att.originalName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to download attachment'));
    }
  };

  const handleDelete = async (att: AttachmentItem) => {
    if (!(await confirmDialog(`Delete attachment "${att.originalName}"?`))) return;
    try {
      await api.delete(`/attachments/${att.id}`);
      await loadAttachments();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to remove attachment'));
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-blue-600" />
          <span>
            {title} ({items.length})
          </span>
        </h4>
        {!readOnly && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.gif,.pdf,.xlsx,.xls,.csv,.doc,.docx"
              onChange={handleUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/50 dark:hover:bg-blue-900/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 rounded-lg text-[11px] font-semibold transition-colors disabled:opacity-50"
            >
              {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{uploading ? 'Uploading...' : 'Attach File'}</span>
            </button>
          </>
        )}
      </div>

      {loading ? (
        <p className="text-[11px] text-slate-400 italic">Loading attachments...</p>
      ) : items.length === 0 ? (
        <p className="text-[11px] text-slate-400 italic">
          No invoices, photos, or supporting documents attached yet.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {items.map((att) => {
            const isPreviewable = /^(image\/|application\/pdf$)/.test(att.mimeType);
            const isImage = att.mimeType.startsWith('image/');
            return (
              <li key={att.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <div className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-slate-500">
                    {isImage ? <ImageIcon className="w-3.5 h-3.5 text-emerald-600" /> : <FileText className="w-3.5 h-3.5 text-blue-600" />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">{att.originalName}</p>
                    <p className="text-[10px] text-slate-400">
                      {formatBytes(att.fileSize)} • {new Date(att.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {isPreviewable && (
                    <button
                      type="button"
                      onClick={() => handleFetchFile(att, true)}
                      className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                      title="Preview in browser"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleFetchFile(att, false)}
                    className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                    title="Download file"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => handleDelete(att)}
                      className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg"
                      title="Delete attachment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
