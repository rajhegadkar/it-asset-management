import React, { useEffect, useState } from 'react';
import { api, apiErrorMessage } from '../api/client.js';
import { StatusBadge } from '../components/StatusBadge.js';
import { Download, RefreshCw, TrendingDown } from 'lucide-react';
import { useBranding } from '../customization/BrandingContext.js';
import { notify } from '../components/ui/dialogs.js';

type ReportTab =
  | 'inventory'
  | 'warranty'
  | 'allocations'
  | 'maintenance'
  | 'licenses'
  | 'consumables'
  | 'disposals'
  | 'depreciation';

interface ColumnSpec {
  headers: [string, string, string, string, string, string];
  renderRow: (row: any, idx: number, helpers: { formatCurrency: (n: any) => string; formatDate: (d: any) => string }) => React.ReactNode[];
}

export const ReportsPage: React.FC = () => {
  const { formatCurrency, formatDate } = useBranding();
  const [activeReport, setActiveReport] = useState<ReportTab>('inventory');
  const [reportData, setReportData] = useState<any[]>([]);
  const [depSummary, setDepSummary] = useState<any | null>(null);
  const [depMethod, setDepMethod] = useState<'STRAIGHT_LINE' | 'DECLINING_BALANCE'>('STRAIGHT_LINE');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<string | null>(null);

  const fetchReport = async () => {
    setLoading(true);
    try {
      if (activeReport === 'depreciation') {
        const res = await api.get(`/reports/depreciation?method=${depMethod}`);
        const payload = res.data?.data;
        setReportData(payload?.assets || []);
        setDepSummary(payload?.summary || null);
      } else {
        setDepSummary(null);
        const res = await api.get(`/reports/${activeReport}`);
        setReportData(res.data?.data || []);
      }
    } catch (err) {
      console.error('Report fetch error:', err);
      setReportData([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReport();
  }, [activeReport, depMethod]);

  const handleExport = async (format: 'xlsx' | 'csv') => {
    setExporting(format);
    try {
      const methodParam = activeReport === 'depreciation' ? `&method=${depMethod}` : '';
      const res = await api.get(`/reports/export?entity=${activeReport}&format=${format}${methodParam}`, {
        responseType: 'blob',
      });
      const mimeType =
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv;charset=utf-8;';
      const blob = new Blob([res.data], { type: mimeType });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${activeReport}-audit-report.${format}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('Export error:', err);
      notify(apiErrorMessage(err, 'Failed to export report. Please check your access and try again.'));
    } finally {
      setExporting(null);
    }
  };

  const COLUMN_SPECS: Record<ReportTab, ColumnSpec> = {
    inventory: {
      headers: ['Asset ID / Tag', 'Asset Name', 'Category / Dept', 'Status / Custody', 'Purchase Cost', 'Purchase Date'],
      renderRow: (row, _i, { formatCurrency: fc, formatDate: fd }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
          {row.assetId}
          {row.assetTag ? <span className="block text-[10px] text-slate-400">{row.assetTag}</span> : null}
        </span>,
        <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>,
        <span>{row.category?.name || 'General'}{row.department?.name ? ` • ${row.department.name}` : ''}</span>,
        row.currentEmployee ? (
          <span>
            {row.currentEmployee.firstName} {row.currentEmployee.lastName}
            <span className="block text-[10px] text-slate-400">{row.status}</span>
          </span>
        ) : (
          <StatusBadge status={row.status} />
        ),
        <span className="font-semibold">{fc(row.purchaseCost)}</span>,
        <span className="font-mono text-[11px] text-slate-500">{fd(row.purchaseDate)}</span>,
      ],
    },
    warranty: {
      headers: ['Asset Tag / ID', 'Asset Name', 'Vendor / Category', 'Custody Status', 'Purchase Cost', 'Warranty Expiry'],
      renderRow: (row, _i, { formatCurrency: fc, formatDate: fd }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{row.assetTag || row.assetId}</span>,
        <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>,
        <span>{row.vendor?.name || row.category?.name || 'Manufacturer'}</span>,
        row.currentEmployee ? (
          <span>{row.currentEmployee.firstName} {row.currentEmployee.lastName}</span>
        ) : (
          <StatusBadge status={row.status} />
        ),
        <span className="font-semibold">{fc(row.purchaseCost)}</span>,
        <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400 font-semibold">{fd(row.warrantyEnd)}</span>,
      ],
    },
    allocations: {
      headers: ['Asset Tag / ID', 'Asset & Custodian', 'Dept & Type', 'Handover Status', 'Asset Cost', 'Allocation Date'],
      renderRow: (row, idx, { formatCurrency: fc, formatDate: fd }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
          {row.asset?.assetTag || row.asset?.assetId || `ASG-${idx + 1}`}
        </span>,
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100 block">{row.asset?.name || 'N/A'}</span>
          <span className="text-[11px] text-slate-500">
            {row.employee ? `${row.employee.firstName} ${row.employee.lastName} (${row.employee.employeeId})` : 'N/A'}
          </span>
        </div>,
        <span>
          {row.employee?.department?.name || 'Standard'} • {row.allocationType || 'PERMANENT'}
        </span>,
        <div className="space-y-0.5">
          <StatusBadge status={row.status} />
          <span className="block text-[10px] text-slate-400">
            {row.termsAccepted ? 'Signed Receipt' : 'Pending Signature'}
          </span>
        </div>,
        <span className="font-semibold">{fc(row.asset?.purchaseCost ?? 0)}</span>,
        <span className="font-mono text-[11px] text-slate-500">{fd(row.allocationDate)}</span>,
      ],
    },
    maintenance: {
      headers: ['Asset Tag / ID', 'Asset & Issue', 'Vendor / Type', 'Completion', 'Service Cost', 'Start Date'],
      renderRow: (row, idx, { formatCurrency: fc, formatDate: fd }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">
          {row.asset?.assetTag || row.asset?.assetId || `MNT-${idx + 1}`}
        </span>,
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100 block">{row.asset?.name || 'N/A'}</span>
          <span className="text-[11px] text-slate-500 line-clamp-1">{row.issue}</span>
        </div>,
        <span>{row.vendor?.name || 'Internal IT'} • {row.maintenanceType}</span>,
        <StatusBadge status={row.endDate ? 'COMPLETED' : 'UNDER_MAINTENANCE'} />,
        <span className="font-semibold">{fc(row.cost ?? 0)}</span>,
        <span className="font-mono text-[11px] text-slate-500">{fd(row.startDate)}</span>,
      ],
    },
    licenses: {
      headers: ['Software / Publisher', 'License Type', 'Vendor', 'Seat Utilization', 'Total Cost', 'Expiry Date'],
      renderRow: (row, _idx, { formatCurrency: fc, formatDate: fd }) => [
        <div>
          <span className="font-bold text-blue-600 dark:text-blue-400 block">{row.softwareName}</span>
          <span className="text-[10px] text-slate-400">{row.publisher}</span>
        </div>,
        <span className="font-mono">{row.licenseType}</span>,
        <span>{row.vendor?.name || 'Direct'}</span>,
        <span className="font-semibold">
          {row.quantityUsed} / {row.quantityPurchased} seats
        </span>,
        <span className="font-semibold">{fc(row.cost ?? 0)}</span>,
        <span className="font-mono text-[11px] text-slate-500">{row.expiryDate ? fd(row.expiryDate) : 'Perpetual'}</span>,
      ],
    },
    consumables: {
      headers: ['Item Code', 'Item Name', 'Category / Location', 'Stock vs Threshold', 'Unit Cost', 'Inventory Value'],
      renderRow: (row, _idx, { formatCurrency: fc }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{row.itemCode}</span>,
        <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>,
        <span>{row.category}{row.location?.name ? ` • ${row.location.name}` : ''}</span>,
        <span className={`font-semibold ${row.stockQuantity <= row.minQuantity ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400'}`}>
          {row.stockQuantity} units (min {row.minQuantity})
        </span>,
        <span className="font-semibold">{fc(row.unitCost ?? 0)}</span>,
        <span className="font-semibold">{fc((row.stockQuantity || 0) * (row.unitCost || 0))}</span>,
      ],
    },
    disposals: {
      headers: ['Asset Tag / ID', 'Asset Name', 'Method & Reason', 'Approved By', 'Salvage Value', 'Disposal Date'],
      renderRow: (row, _idx, { formatCurrency: fc, formatDate: fd }) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{row.assetTag || row.assetId}</span>,
        <span className="font-semibold text-slate-900 dark:text-slate-100">{row.name}</span>,
        <div>
          <span className="font-semibold block">{row.disposalMethod || 'DISPOSED'}</span>
          <span className="text-[11px] text-slate-500 line-clamp-1">{row.disposalReason || 'End of lifecycle'}</span>
        </div>,
        <span>{row.disposalApprovedBy || 'IT Admin'}</span>,
        <span className="font-semibold">{fc(row.disposalValue ?? 0)}</span>,
        <span className="font-mono text-[11px] text-slate-500">{fd(row.disposalDate)}</span>,
      ],
    },
    depreciation: {
      headers: ['Asset Tag / ID', 'Asset & Category', 'Life & Elapsed', 'Original Cost', 'Accum. Depreciation', 'Current NBV'],
      renderRow: (row) => [
        <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{row.assetTag || row.assetId}</span>,
        <div>
          <span className="font-semibold text-slate-900 dark:text-slate-100 block">{row.name}</span>
          <span className="text-[10px] text-slate-400">{row.categoryName} • {row.departmentName}</span>
        </div>,
        <span className="text-[11px]">
          {row.expectedLifeYears} yrs ({row.elapsedMonths} mo used, {row.depreciationPercent}%)
        </span>,
        <span className="font-semibold">{formatCurrency(row.purchaseCost)}</span>,
        <span className="font-semibold text-amber-600 dark:text-amber-400">-{formatCurrency(row.accumulatedDepreciation)}</span>,
        <span className="font-bold text-emerald-700 dark:text-emerald-400">{formatCurrency(row.netBookValue)}</span>,
      ],
    },
  };

  const activeSpec = COLUMN_SPECS[activeReport];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Enterprise Audit & Compliance Reports
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Generate and export comprehensive audits across hardware, software licenses, warranties, maintenance, custody, and depreciation NBV
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleExport('xlsx')}
            disabled={exporting !== null}
            className="flex items-center space-x-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting === 'xlsx' ? 'Exporting...' : 'Export Excel'}</span>
          </button>
          <button
            onClick={() => handleExport('csv')}
            disabled={exporting !== null}
            className="flex items-center space-x-1.5 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 disabled:opacity-50 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold shadow-sm hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting === 'csv' ? 'Exporting...' : 'Export CSV'}</span>
          </button>
        </div>
      </div>

      {/* Report Switcher Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'inventory', label: 'Full Asset Inventory' },
          { id: 'warranty', label: 'Warranties Expiring Soon' },
          { id: 'allocations', label: 'Custody Allocations' },
          { id: 'maintenance', label: 'Maintenance & Service' },
          { id: 'licenses', label: 'SAM Software Licenses' },
          { id: 'consumables', label: 'Consumables & Spares' },
          { id: 'disposals', label: 'Retired & Disposed Assets' },
          { id: 'depreciation', label: 'Book Value & Depreciation' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveReport(tab.id as ReportTab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              activeReport === tab.id
                ? 'bg-blue-600 text-white shadow-sm'
                : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Depreciation Financial KPI Strip */}
      {activeReport === 'depreciation' && depSummary && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-[11px] font-semibold text-slate-500 block">Original Fleet Cost</span>
            <span className="text-lg font-bold text-slate-900 dark:text-white">{formatCurrency(depSummary.totalPurchaseCost)}</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-[11px] font-semibold text-slate-500 block">Accumulated Depreciation</span>
            <span className="text-lg font-bold text-amber-600 dark:text-amber-400">{formatCurrency(depSummary.totalAccumulatedDepreciation)}</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-[11px] font-semibold text-slate-500 block">Current Net Book Value</span>
            <span className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatCurrency(depSummary.totalNetBookValue)}</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
            <span className="text-[11px] font-semibold text-slate-500 block">Fully Depreciated Assets</span>
            <span className="text-lg font-bold text-slate-900 dark:text-white">{depSummary.fullyDepreciatedCount} / {depSummary.assetCount}</span>
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm flex flex-col justify-between">
            <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <TrendingDown className="w-3.5 h-3.5 text-blue-500" /> Schedule Method
            </span>
            <select
              value={depMethod}
              onChange={(e) => setDepMethod(e.target.value as any)}
              className="mt-1 px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold"
            >
              <option value="STRAIGHT_LINE">Straight-Line (SLN)</option>
              <option value="DECLINING_BALANCE">Double-Declining (DDB)</option>
            </select>
          </div>
        </div>
      )}

      {/* Report Results Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 uppercase tracking-wide">
            {activeReport.replace(/_/g, ' ')} Audit Report ({reportData.length} records)
          </h3>
          <button
            onClick={fetchReport}
            className="p-1.5 text-slate-500 hover:text-blue-600 rounded"
            title="Refresh"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase tracking-wider font-semibold">
              <tr>
                {activeSpec.headers.map((h) => (
                  <th key={h} className="py-3 px-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-blue-600" />
                    <span>Compiling audit report...</span>
                  </td>
                </tr>
              ) : reportData.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-500">
                    No matching records found for this audit category.
                  </td>
                </tr>
              ) : (
                reportData.map((row, idx) => {
                  const cells = activeSpec.renderRow(row, idx, { formatCurrency, formatDate });
                  return (
                    <tr
                      key={row.id || idx}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      {cells.map((cell, ci) => (
                        <td key={ci} className="py-3 px-4 text-slate-700 dark:text-slate-300">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
