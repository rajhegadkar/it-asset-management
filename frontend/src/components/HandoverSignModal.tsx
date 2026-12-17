import React, { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal.js';
import { api, apiErrorMessage } from '../api/client.js';
import { ShieldCheck, Download, Eraser, PenTool } from 'lucide-react';
import { notify } from './ui/dialogs.js';

interface HandoverSignModalProps {
  isOpen: boolean;
  onClose: () => void;
  assignment: any;
  onSignedSuccess?: () => void;
}

const DEFAULT_TERMS = [
  '1. I acknowledge that I have received the listed IT equipment and bundled peripherals in good physical and working condition.',
  '2. The asset is corporate property issued exclusively for conducting official business responsibilities in accordance with IT Security Policy.',
  '3. I agree to exercise reasonable care, not install unauthorized software, and immediately report any damage, loss, or theft to IT Operations within 24 hours.',
  '4. Upon resignation, transfer, or request by IT management, I will promptly return all assigned hardware and accessories in functional condition.',
];

export const HandoverSignModal: React.FC<HandoverSignModalProps> = ({
  isOpen,
  onClose,
  assignment,
  onSignedSuccess,
}) => {
  const [agreed, setAgreed] = useState(false);
  const [signatureName, setSignatureName] = useState('');
  const [hasStroke, setHasStroke] = useState(false);
  const [requireCanvas, setRequireCanvas] = useState(true);
  const [termsLines, setTermsLines] = useState<string[]>(DEFAULT_TERMS);
  const [submitting, setSubmitting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  useEffect(() => {
    if (!isOpen) return;
    setAgreed(false);
    setHasStroke(false);
    setSignatureName(
      assignment?.employee ? `${assignment.employee.firstName || ''} ${assignment.employee.lastName || ''}`.trim() : ''
    );
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }

    Promise.all([
      api.get('/customization/pdf-templates').catch(() => null),
      api.get('/customization/features').catch(() => null),
    ]).then(([pdfRes, featRes]) => {
      const customTerms = pdfRes?.data?.data?.customHandoverTerms;
      if (typeof customTerms === 'string' && customTerms.trim()) {
        const parsed = customTerms.split('\n').map((l: string) => l.trim()).filter(Boolean);
        if (parsed.length) setTermsLines(parsed);
      } else {
        setTermsLines(DEFAULT_TERMS);
      }
      const sigFlag = featRes?.data?.data?.enableDigitalSignature;
      setRequireCanvas(sigFlag !== false);
    });
  }, [isOpen, assignment]);

  if (!assignment) return null;

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    drawingRef.current = true;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext('2d');
    if (!ctx) return;
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasStroke(false);
  };

  const canSubmit = agreed && !submitting && (hasStroke || (!requireCanvas && !!signatureName.trim()));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    try {
      const payloadSignature =
        hasStroke && canvasRef.current ? canvasRef.current.toDataURL('image/png') : signatureName.trim();
      await api.post(`/allocations/acknowledge/${assignment.id}`, {
        signatureData: payloadSignature,
      });
      if (onSignedSuccess) onSignedSuccess();
      onClose();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to submit acknowledgement.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      const res = await api.get(`/allocations/handover-pdf/${assignment.id}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `handover-certificate-${assignment.asset?.assetId || 'doc'}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch {
      notify('Failed to generate PDF document');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Asset Handover & Digital Custody Acknowledgement" maxWidth="xl">
      <div className="space-y-4">
        <div className="p-3.5 bg-slate-50 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between">
          <div>
            <span className="text-xs font-mono font-bold text-blue-600 dark:text-blue-400">
              {assignment.asset?.assetId}
            </span>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {assignment.asset?.name}
            </h4>
            <p className="text-xs text-slate-500">
              Serial No: {assignment.asset?.serialNumber} • Allocated:{' '}
              {new Date(assignment.allocationDate).toLocaleDateString()}
            </p>
          </div>
          <button
            type="button"
            onClick={handleDownloadPdf}
            className="flex items-center space-x-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-600 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5 text-blue-500" />
            <span>Download PDF</span>
          </button>
        </div>

        {/* Terms Box (respects Customization Center customHandoverTerms) */}
        <div className="bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-2 max-h-40 overflow-y-auto">
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            Terms of Asset Custody & Security Policy:
          </p>
          {termsLines.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <label className="flex items-start space-x-3 cursor-pointer">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 font-medium">
              I have read, understood, and agree to the custody terms above and verify possession of the equipment.
            </span>
          </label>

          {/* HTML5 Canvas Signature Pad (embeds crisp PNG signature in generated PDF certificates) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <PenTool className="w-3.5 h-3.5 text-blue-600" />
                <span>
                  Digital Signature Pad {requireCanvas ? '(Draw signature below *)' : '(Optional drawing pad)'}
                </span>
              </label>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600"
              >
                <Eraser className="w-3 h-3" />
                <span>Clear Pad</span>
              </button>
            </div>
            <div className="relative rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white overflow-hidden">
              <canvas
                ref={canvasRef}
                width={520}
                height={130}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-32 touch-none cursor-crosshair block"
                data-testid="handover-signature-canvas"
              />
              {!hasStroke && (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-slate-400">
                  Sign here with mouse, trackpad, touch, or stylus
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Legal Name {!requireCanvas && '(Required if not drawing above)'}
            </label>
            <input
              type="text"
              value={signatureName}
              onChange={(e) => setSignatureName(e.target.value)}
              placeholder="e.g. John Doe"
              className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex items-center space-x-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Signing...' : 'Sign & Complete Acknowledgement'}</span>
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
};
