import React, { useEffect, useState } from 'react';
import { api, apiErrorMessage } from '../api/client.js';
import { useAuth } from '../context/AuthContext.js';
import { AssetAssignment, Ticket } from '../types/index.js';
import { StatusBadge } from '../components/StatusBadge.js';
import { HandoverSignModal } from '../components/HandoverSignModal.js';
import { Modal } from '../components/Modal.js';
import { AttachmentVault } from '../components/AttachmentVault.js';
import { CustomFieldRenderer } from '../customization/CustomFieldRenderer.js';
import { CustomFieldDisplay } from '../customization/CustomFieldDisplay.js';
import {
  Laptop,
  Download,
  ShieldCheck,
  CheckCircle2,
  LifeBuoy,
  Plus,
  RefreshCw,
  Clock,
  HardDrive,
  Cpu,
  Search,
  Tag,
  X,
  MessageSquare,
} from 'lucide-react';
import { notify } from '../components/ui/dialogs.js';

export const EmployeePortalPage: React.FC = () => {
  const { user } = useAuth();

  const [allAssignments, setAssignments] = useState<AssetAssignment[]>([]);
  // Only equipment the employee holds right now; returned / transferred items go to the history list
  const assignments = allAssignments.filter((a: any) => !a.status || a.status === 'ACTIVE');
  const pastAssignments = allAssignments.filter((a: any) => a.status && a.status !== 'ACTIVE');
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [inspectAsset, setInspectAsset] = useState<any | null>(null);

  // Modals state
  const [signModalOpen, setSignModalOpen] = useState(false);
  const [ticketModalOpen, setTicketModalOpen] = useState(false);
  const [selectedAssignment, setSelectedAssignment] = useState<AssetAssignment | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [ticketDetailLoading, setTicketDetailLoading] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replySubmitting, setReplySubmitting] = useState(false);
  const [ticketCustomFields, setTicketCustomFields] = useState<Record<string, any>>({});

  const [ticketForm, setTicketForm] = useState({
    subject: '',
    description: '',
    category: 'HARDWARE',
    priority: 'MEDIUM',
    assetId: '',
  });

  const fetchMyData = async () => {
    setLoading(true);
    try {
      const empId = user?.employeeProfile?.id;
      if (empId) {
        const [asgRes, tktRes] = await Promise.all([
          api.get(`/allocations/assignments?employeeId=${empId}`),
          api.get(`/tickets?requesterId=${empId}`),
        ]);
        setAssignments(asgRes.data.data);
        setTickets(tktRes.data.data);
      }
    } catch (e) {
      console.error('Failed to load employee portal data:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchMyData();
  }, [user]);

  const handleDownloadHandover = async (assignmentId: string, assetTag: string) => {
    try {
      const res = await api.get(`/allocations/handover-pdf/${assignmentId}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `my-asset-handover-${assetTag}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch {
      notify('Failed to generate PDF document');
    }
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/tickets', {
        ...ticketForm,
        requesterId: user?.employeeProfile?.id,
        customFields: Object.keys(ticketCustomFields).length > 0 ? ticketCustomFields : undefined,
      });
      setTicketModalOpen(false);
      setTicketCustomFields({});
      setTicketForm({ subject: '', description: '', category: 'HARDWARE', priority: 'MEDIUM', assetId: '' });
      fetchMyData();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to raise ticket'));
    }
  };

  const handleOpenTicket = async (t: Ticket) => {
    setSelectedTicket(t);
    setTicketDetailLoading(true);
    setReplyText('');
    try {
      const res = await api.get(`/tickets/${t.id}`);
      if (res.data?.data) setSelectedTicket(res.data.data);
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to load ticket conversation'));
    } finally {
      setTicketDetailLoading(false);
    }
  };

  const handlePostReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setReplySubmitting(true);
    try {
      await api.post(`/tickets/${selectedTicket.id}/comments`, { comment: replyText.trim() });
      setReplyText('');
      const res = await api.get(`/tickets/${selectedTicket.id}`);
      if (res.data?.data) setSelectedTicket(res.data.data);
      fetchMyData();
    } catch (err: any) {
      notify(apiErrorMessage(err, 'Failed to send reply'));
    } finally {
      setReplySubmitting(false);
    }
  };

  const filteredAssignments = assignments.filter((asg) => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    const tag = asg.asset?.assetTag?.toLowerCase() || '';
    const id = asg.asset?.assetId?.toLowerCase() || '';
    const name = asg.asset?.name?.toLowerCase() || '';
    const sn = asg.asset?.serialNumber?.toLowerCase() || '';
    return tag.includes(q) || id.includes(q) || name.includes(q) || sn.includes(q);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Employee Self-Service Equipment Portal
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Review your assigned equipment custody, download handover receipts, and raise hardware support requests
          </p>
        </div>

        <button
          onClick={() => setTicketModalOpen(true)}
          className="self-start sm:self-auto flex items-center space-x-1.5 px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Report Issue / Support</span>
        </button>
      </div>

      {/* Assigned Assets List */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center space-x-2">
            <Laptop className="w-4 h-4 text-blue-500" />
            <span>Currently Assigned Hardware in Your Custody ({assignments.length})</span>
          </h3>

          {assignments.length > 0 && (
            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search tag, serial, or model..."
                className="w-full pl-9 pr-8 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-8 text-center text-slate-500 text-xs">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
            <span>Loading equipment records...</span>
          </div>
        ) : assignments.length === 0 ? (
          <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center text-xs text-slate-500">
            No IT hardware assets currently registered to your profile.
          </div>
        ) : filteredAssignments.length === 0 ? (
          <div className="p-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl text-center text-xs text-slate-500">
            No equipment matches "{searchTerm}".
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAssignments.map((asg) => (
              <div
                key={asg.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-sm space-y-4"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center space-x-2">
                      <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950 px-2 py-0.5 rounded border border-blue-200 dark:border-blue-800">
                        {asg.asset?.assetTag || asg.asset?.assetId}
                      </span>
                      <button
                        type="button"
                        onClick={() => setInspectAsset(asg.asset)}
                        className="px-2 py-0.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50 text-blue-600 dark:text-blue-400 rounded text-[11px] font-semibold border border-blue-200 dark:border-blue-800/60 inline-flex items-center space-x-1"
                        title="View equipment specifications"
                      >
                        <Tag className="w-3 h-3" />
                        <span>Specs</span>
                      </button>
                    </div>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-1.5">
                      {asg.asset?.name}
                    </h4>
                    <p className="text-xs text-slate-500">
                      S/N: {asg.asset?.serialNumber} • Allocated on:{' '}
                      {new Date(asg.allocationDate).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusBadge status={asg.asset?.status || 'ASSIGNED'} />
                </div>

                {/* Specs */}
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 dark:bg-slate-800/40 p-3 rounded-lg text-slate-600 dark:text-slate-300">
                  <div>
                    <span className="text-[10px] text-slate-400 block">CPU</span>
                    <span className="font-semibold">{asg.asset?.cpu || 'Standard Specs'}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">RAM & Storage</span>
                    <span className="font-semibold">{asg.asset?.ram || '16GB'} • {asg.asset?.storage || '512GB'}</span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  {asg.termsAccepted ? (
                    <span className="inline-flex items-center text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-4 h-4 mr-1" />
                      <span>Custody Acknowledged</span>
                    </span>
                  ) : (
                    <button
                      onClick={() => {
                        setSelectedAssignment(asg);
                        setSignModalOpen(true);
                      }}
                      className="flex items-center space-x-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shadow-sm"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>Sign Handover Receipt</span>
                    </button>
                  )}

                  <button
                    onClick={() => handleDownloadHandover(asg.id, asg.asset?.assetTag)}
                    className="flex items-center space-x-1.5 px-3 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 rounded-lg text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download PDF</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {pastAssignments.length > 0 && (
          <details className="group card p-0 overflow-hidden" data-testid="portal-history">
            <summary className="cursor-pointer select-none list-none flex items-center justify-between px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
              <span>Previously held equipment ({pastAssignments.length})</span>
              <span className="text-xs font-normal text-slate-400 group-open:hidden">Show</span>
              <span className="text-xs font-normal text-slate-400 hidden group-open:inline">Hide</span>
            </summary>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
              {pastAssignments.map((asg: any) => (
                <li key={asg.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">{asg.asset?.name}</div>
                    <div className="text-slate-500 font-mono">
                      {asg.asset?.assetTag} · {asg.status === 'RETURNED' ? 'Returned' : asg.status?.toLowerCase()}
                      {asg.returnedAt ? ` on ${new Date(asg.returnedAt).toLocaleDateString()}` : ''}
                    </div>
                  </div>
                  <button
                    onClick={() => handleDownloadHandover(asg.id, asg.asset?.assetTag)}
                    className="btn-ghost text-xs"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Receipt
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      {/* Tickets History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            My Support Requests & Tickets ({tickets.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider font-semibold">
              <tr>
                <th className="py-3 px-4">Ticket #</th>
                <th className="py-3 px-4">Subject</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date Raised</th>
                <th className="py-3 px-4 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {tickets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">
                    No support tickets requested.
                  </td>
                </tr>
              ) : (
                tickets.map((t) => (
                  <tr
                    key={t.id}
                    onClick={() => handleOpenTicket(t)}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    data-testid={`portal-ticket-row-${t.ticketNumber}`}
                  >
                    <td className="py-3 px-4 font-mono font-bold text-blue-600 dark:text-blue-400">
                      {t.ticketNumber}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {t.subject}
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={t.priority} type="priority" />
                    </td>
                    <td className="py-3 px-4">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-500">
                      {new Date(t.createdAt).toLocaleDateString()}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenTicket(t);
                        }}
                        className="px-2.5 py-1 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 hover:text-blue-600 rounded text-[11px] font-semibold"
                      >
                        View / Reply
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Sign Modal */}
      <HandoverSignModal
        isOpen={signModalOpen}
        onClose={() => setSignModalOpen(false)}
        assignment={selectedAssignment}
        onSignedSuccess={() => fetchMyData()}
      />

      {/* Raise Ticket Modal */}
      <Modal
        isOpen={ticketModalOpen}
        onClose={() => setTicketModalOpen(false)}
        title="Report IT Hardware / Software Issue"
        maxWidth="md"
      >
        <form onSubmit={handleCreateTicket} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Select Related Equipment
            </label>
            <select
              value={ticketForm.assetId}
              onChange={(e) => setTicketForm({ ...ticketForm, assetId: e.target.value })}
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              <option value="">-- General Issue / No specific asset --</option>
              {assignments.map((asg) => (
                <option key={asg.asset.id} value={asg.asset.id}>
                  [{asg.asset.assetTag || asg.asset.assetId}] {asg.asset.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Subject *
            </label>
            <input
              type="text"
              required
              value={ticketForm.subject}
              onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
              placeholder="e.g. Screen flickering or battery discharging rapidly"
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Description *
            </label>
            <textarea
              required
              rows={4}
              value={ticketForm.description}
              onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
              placeholder="Describe the issue and when it started occurring..."
              className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg"
            />
          </div>

          <CustomFieldRenderer entity="TICKET" values={ticketCustomFields} onChange={setTicketCustomFields} />

          <div className="flex justify-end space-x-2 pt-4 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setTicketModalOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 dark:text-slate-400"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-sm"
            >
              Submit Support Ticket
            </button>
          </div>
        </form>
      </Modal>

      {/* Ticket Thread & Reply Modal (Employee Portal) */}
      {selectedTicket && (
        <Modal
          isOpen={!!selectedTicket}
          onClose={() => setSelectedTicket(null)}
          title={`Support Ticket — ${selectedTicket.ticketNumber}`}
          maxWidth="2xl"
        >
          <div className="space-y-4 text-xs">
            <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{selectedTicket.subject}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Created {new Date(selectedTicket.createdAt).toLocaleString()}
                  {selectedTicket.assignedEngineer
                    ? ` • Assigned to ${selectedTicket.assignedEngineer.firstName} ${selectedTicket.assignedEngineer.lastName}`
                    : ' • Pending IT assignment'}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <StatusBadge status={selectedTicket.priority} type="priority" />
                <StatusBadge status={selectedTicket.status} />
              </div>
            </div>

            <div className="p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl text-slate-700 dark:text-slate-300">
              <p className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Description</p>
              <p className="whitespace-pre-wrap">{selectedTicket.description}</p>
            </div>

            <CustomFieldDisplay customFields={selectedTicket.customFields} entity="TICKET" title="Ticket Attributes" />

            <AttachmentVault entityType="TICKET" entityId={selectedTicket.id} title="Screenshots & Diagnostic Files" />

            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <h4 className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5 text-blue-600" />
                <span>Support Conversation ({(selectedTicket.comments || []).length})</span>
              </h4>
              {ticketDetailLoading ? (
                <p className="text-slate-400 italic">Loading messages...</p>
              ) : (selectedTicket.comments || []).length === 0 ? (
                <p className="text-slate-400 italic">No staff responses posted yet.</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {(selectedTicket.comments || []).map((c: any) => (
                    <div key={c.id} className="p-2.5 bg-slate-50 dark:bg-slate-800 rounded-lg space-y-1">
                      <div className="flex items-center justify-between font-semibold text-slate-800 dark:text-slate-200">
                        <span>{c.authorName}</span>
                        <span className="text-[10px] text-slate-400">{new Date(c.createdAt).toLocaleString()}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-300 text-[11px] whitespace-pre-wrap">{c.comment}</p>
                    </div>
                  ))}
                </div>
              )}

              <form onSubmit={handlePostReply} className="flex items-center gap-2 pt-2">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a reply or clarification for IT support..."
                  className="flex-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-xs"
                />
                <button
                  type="submit"
                  disabled={!replyText.trim() || replySubmitting}
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold disabled:opacity-50"
                >
                  {replySubmitting ? 'Sending...' : 'Send Reply'}
                </button>
              </form>
            </div>
          </div>
        </Modal>
      )}

      {/* Read-only Assigned Equipment Summary Modal */}
      {inspectAsset && (
        <Modal
          isOpen={!!inspectAsset}
          onClose={() => setInspectAsset(null)}
          title={`Equipment Specs — ${inspectAsset.assetTag || inspectAsset.assetId}`}
          maxWidth="md"
        >
          <div className="space-y-3 text-xs">
            <div>
              <h4 className="font-bold text-sm text-slate-900 dark:text-white">{inspectAsset.name}</h4>
              <p className="text-slate-500">Serial Number: <span className="font-mono">{inspectAsset.serialNumber}</span></p>
            </div>
            <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 dark:bg-slate-800/50 rounded-xl">
              <div><span className="text-slate-400 block">Manufacturer</span><strong>{inspectAsset.manufacturer || 'Standard'}</strong></div>
              <div><span className="text-slate-400 block">Model</span><strong>{inspectAsset.model || 'N/A'}</strong></div>
              <div><span className="text-slate-400 block">Processor</span><strong>{inspectAsset.cpu || 'N/A'}</strong></div>
              <div><span className="text-slate-400 block">RAM / Storage</span><strong>{inspectAsset.ram || 'N/A'} / {inspectAsset.storage || 'N/A'}</strong></div>
              <div><span className="text-slate-400 block">Operating System</span><strong>{inspectAsset.operatingSystem || 'N/A'}</strong></div>
              <div><span className="text-slate-400 block">Warranty End</span><strong>{inspectAsset.warrantyEnd ? new Date(inspectAsset.warrantyEnd).toLocaleDateString() : 'N/A'}</strong></div>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
