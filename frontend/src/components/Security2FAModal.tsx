import React, { useState } from 'react';
import { Modal } from './Modal.js';
import { api, apiErrorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.js';
import { ShieldCheck, KeyRound, Copy, Check, AlertTriangle, Lock, LogOut } from 'lucide-react';
import { notify } from './ui/dialogs.js';

interface Security2FAModalProps {
  isOpen: boolean;
  onClose: () => void;
  mandatory?: boolean;
  initialTab?: '2fa' | 'password';
}

export const Security2FAModal: React.FC<Security2FAModalProps> = ({
  isOpen,
  onClose,
  mandatory = false,
  initialTab = '2fa',
}) => {
  const { user, login, logout, refreshUser } = useAuth();
  const [tab, setTab] = useState<'2fa' | 'password'>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // 2FA setup states
  const [currentPassword, setCurrentPassword] = useState('');
  const [setupData, setSetupData] = useState<{ secret: string; otpAuthUrl: string; qrCodeDataUrl?: string } | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);

  // Disable 2FA state
  const [disablePwd, setDisablePwd] = useState('');
  const [disableCode, setDisableCode] = useState('');

  // Change password state
  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });

  const handleClose = () => {
    if (mandatory && !user?.twoFactorEnabled) return;
    setError(null);
    setSetupData(null);
    setOtpCode('');
    setRecoveryCodes(null);
    setCurrentPassword('');
    setDisablePwd('');
    setDisableCode('');
    onClose();
  };

  const handleStartSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/auth/setup-2fa', { currentPassword });
      setSetupData(res.data.data);
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Unable to initialize 2FA setup'));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await api.post('/auth/enable-2fa', { code: otpCode.trim() });
      setRecoveryCodes(res.data.data.recoveryCodes || []);
      await refreshUser();
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Invalid authenticator verification code'));
    } finally {
      setLoading(false);
    }
  };

  const handleDisable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await api.post('/auth/disable-2fa', { currentPassword: disablePwd, code: disableCode.trim() });
      notify('Two-Factor Authentication disabled. Signing out to refresh session...');
      await logout();
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Could not disable 2FA'));
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/auth/change-password', {
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword,
      });
      if (user && res.data?.data?.accessToken) {
        login(res.data.data.accessToken, { ...user, mustChangePassword: false }, res.data.data.refreshToken);
      }
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      notify('Password updated successfully. All other sessions have been signed out.');
      handleClose();
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Failed to change password'));
    } finally {
      setLoading(false);
    }
  };

  const downloadRecoveryCodes = () => {
    if (!recoveryCodes?.length) return;
    const text = `Enterprise ITAM 2FA Single-Use Recovery Codes (${user?.email})\nGenerated: ${new Date().toISOString()}\n\n${recoveryCodes.join('\n')}\n`;
    const blob = new Blob([text], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `itam-recovery-codes-${user?.username || 'user'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={mandatory ? 'Mandatory 2FA Enrollment Required' : 'Account Security & Two-Factor Authentication'}
      maxWidth="lg"
    >
      <div className="space-y-4 text-xs">
        {mandatory && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-bold">Two-Factor Authentication policy is enforced for IT staff</p>
              <p className="text-[11px] opacity-90 mt-0.5">
                Enroll an authenticator app (Google Authenticator, Microsoft Authenticator, Authy, 1Password) to continue using operational modules.
              </p>
            </div>
          </div>
        )}

        {!mandatory && (
          <div className="flex border-b border-slate-200 dark:border-slate-800 gap-4">
            <button
              type="button"
              onClick={() => { setTab('2fa'); setError(null); }}
              className={`pb-2 text-xs font-semibold border-b-2 transition-colors ${tab === '2fa' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'}`}
            >
              Two-Factor Authentication (TOTP)
            </button>
            <button
              type="button"
              onClick={() => { setTab('password'); setError(null); }}
              className={`pb-2 text-xs font-semibold border-b-2 transition-colors ${tab === 'password' ? 'border-blue-600 text-blue-600 dark:text-blue-400' : 'border-transparent text-slate-500'}`}
            >
              Change Password
            </button>
          </div>
        )}

        {error && (
          <div className="p-2.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg text-rose-700 dark:text-rose-300 font-medium">
            {error}
          </div>
        )}

        {(tab === '2fa' || mandatory) && (
          <div className="space-y-4">
            {recoveryCodes ? (
              <div className="space-y-3">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                  <p className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    <span>2FA Activated — Save Your Single-Use Recovery Codes</span>
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-1">
                    Each recovery code can only be used once if you lose your authenticator device. They will not be shown again.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800 font-mono text-xs">
                  {recoveryCodes.map((c) => (
                    <div key={c} className="px-2 py-1 bg-white dark:bg-slate-900 rounded border border-slate-200 dark:border-slate-800 text-center font-bold">
                      {c}
                    </div>
                  ))}
                </div>
                <div className="flex justify-between items-center pt-2">
                  <button
                    type="button"
                    onClick={downloadRecoveryCodes}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-lg font-semibold"
                  >
                    Download Recovery Codes (.txt)
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : user?.twoFactorEnabled ? (
              <form onSubmit={handleDisable2FA} className="space-y-3">
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-xl flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Two-Factor Authentication is currently <strong>ENABLED</strong> on {user.email}.</span>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Current Password *</label>
                  <input
                    type="password"
                    required
                    value={disablePwd}
                    onChange={(e) => setDisablePwd(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">6-Digit Authenticator Code *</label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={disableCode}
                    onChange={(e) => setDisableCode(e.target.value)}
                    placeholder="000000"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono tracking-widest"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={handleClose} className="px-3 py-2 text-slate-500">Close</button>
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold disabled:opacity-50"
                  >
                    {loading ? 'Disabling...' : 'Disable 2FA'}
                  </button>
                </div>
              </form>
            ) : !setupData ? (
              <form onSubmit={handleStartSetup} className="space-y-3">
                <p className="text-slate-600 dark:text-slate-300">
                  Protect your account with a time-based one-time password (TOTP). Confirm your current password to generate a secret key.
                </p>
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Current Password *</label>
                  <input
                    type="password"
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
                  />
                </div>
                <div className="flex justify-between items-center pt-2">
                  {mandatory ? (
                    <button type="button" onClick={() => logout()} className="inline-flex items-center gap-1.5 text-slate-500 hover:text-rose-600 font-semibold">
                      <LogOut className="w-3.5 h-3.5" /> Sign Out
                    </button>
                  ) : (
                    <button type="button" onClick={handleClose} className="px-3 py-2 text-slate-500">Cancel</button>
                  )}
                  <button
                    type="submit"
                    disabled={loading || !currentPassword}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{loading ? 'Generating...' : 'Generate 2FA Secret & QR'}</span>
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleVerifyEnable} className="space-y-4">
                <div className="flex flex-col sm:flex-row items-center gap-4 p-3 bg-slate-50 dark:bg-slate-950 rounded-xl border border-slate-200 dark:border-slate-800">
                  {setupData.qrCodeDataUrl && (
                    <img
                      src={setupData.qrCodeDataUrl}
                      alt="2FA QR Code"
                      className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                    />
                  )}
                  <div className="space-y-2 flex-1 min-w-0">
                    <p className="font-semibold text-slate-800 dark:text-slate-200">
                      1. Scan this QR code in your authenticator app
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Or enter this setup key manually:
                    </p>
                    <div className="flex items-center gap-1.5">
                      <code className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded font-mono text-[11px] break-all">
                        {setupData.secret}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(setupData.secret);
                          setCopiedSecret(true);
                          setTimeout(() => setCopiedSecret(false), 1800);
                        }}
                        className="p-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-slate-500 hover:text-blue-600"
                        title="Copy key"
                      >
                        {copiedSecret ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    2. Enter the 6-digit verification code from your app *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono tracking-widest text-sm"
                  />
                </div>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSetupData(null)}
                    className="px-3 py-2 text-slate-500"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={loading || otpCode.trim().length < 6}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold disabled:opacity-50"
                  >
                    {loading ? 'Verifying...' : 'Verify & Activate 2FA'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {tab === 'password' && !mandatory && (
          <form onSubmit={handleChangePassword} className="space-y-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Current Password *</label>
              <input
                type="password"
                required
                value={pwdForm.currentPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">New Password *</label>
              <input
                type="password"
                required
                value={pwdForm.newPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                placeholder="Min 10 chars, uppercase, lowercase, number"
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">Confirm New Password *</label>
              <input
                type="password"
                required
                value={pwdForm.confirmPassword}
                onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={handleClose} className="px-3 py-2 text-slate-500">Cancel</button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{loading ? 'Updating...' : 'Update Password'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
};
