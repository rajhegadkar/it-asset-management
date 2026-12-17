import React, { useEffect, useState } from 'react';
import { Modal } from './Modal.js';
import { api, apiErrorMessage } from '../api/client.js';
import { Asset } from '../types/index.js';
import { useAuth } from '../context/AuthContext.js';
import { useBranding } from '../customization/BrandingContext.js';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { notify } from './ui/dialogs.js';

interface AssetDisposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Asset | null;
  onDisposed?: () => void;
}

export const AssetDisposeModal: React.FC<AssetDisposeModalProps> = ({
  isOpen,
  onClose,
  asset,
  onDisposed,
}) => {
  const { user } = useAuth();
  const { branding } = useBranding();
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    disposalMethod: 'E_WASTE_RECYCLER',
    disposalReason: '',
    disposalValue: '',
    disposalApprovedBy: '',
    notes: '',
  });

  useEffect(() => {
    if (isOpen) {
      setForm({
        disposalMethod: 'E_WASTE_RECYCLER',
        disposalReason: '',
        disposalValue: '',
        disposalApprovedBy: user ? `${user.firstName} ${user.lastName}`.trim() : 'IT Administrator',
        notes: '',
      });
    }
  }, [isOpen, user]);

  if (!asset) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/allocations/dispose', {
        assetId: asset.id,
        disposalMethod: form.disposalMethod,
        disposalReason: form.disposalReason.trim(),
        disposalValue: form.disposalValue ? parseFloat(form.disposalValue) : 0,
        disposalApprovedBy: form.disposalApprovedBy.trim(),
        notes: form.notes.trim() || undefined,
      });
      if (onDisposed) onDisposed();
      onClose();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to process asset disposal'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Dispose Asset — ${asset.assetTag || asset.assetId}`} maxWidth="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl flex items-start gap-2.5 text-rose-800 dark:text-rose-200">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
          <div>
            <p className="font-bold">Permanent End-of-Life Disposal ({asset.name})</p>
            <p className="text-[11px] opacity-90 mt-0.5">
              This permanently marks the asset as <strong>DISPOSED</strong>, releases any attached license seats, and archives it from active inventory.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Disposal Method *</label>
            <select
              required
              value={form.disposalMethod}
              onChange={(e) => setForm({ ...form, disposalMethod: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="E_WASTE_RECYCLER">Certified E-Waste Recycler</option>
              <option value="BUYBACK_TRADEIN">Vendor Buyback / Trade-In</option>
              <option value="DONATION">Charitable Donation</option>
              <option value="SOLD">Secondary Market Sale</option>
              <option value="SCRAP">Physical Scrap / Destruction</option>
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Salvage / Recovery Value ({branding.currencySymbol || '$'})
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={form.disposalValue}
              onChange={(e) => setForm({ ...form, disposalValue: e.target.value })}
              placeholder="0.00"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Reason for Disposal *</label>
            <input
              type="text"
              required
              value={form.disposalReason}
              onChange={(e) => setForm({ ...form, disposalReason: e.target.value })}
              placeholder="e.g. End of 5-year lifecycle / Motherboard failure beyond economical repair"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Approved By *</label>
            <input
              type="text"
              required
              value={form.disposalApprovedBy}
              onChange={(e) => setForm({ ...form, disposalApprovedBy: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Audit / Wipe Certificate Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="NIST 800-88 wipe certificate reference, vendor manifest ID..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button type="button" onClick={onClose} className="px-4 py-2 text-slate-500 font-semibold">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold shadow-sm disabled:opacity-50"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{submitting ? 'Disposing...' : 'Confirm Permanent Disposal'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
