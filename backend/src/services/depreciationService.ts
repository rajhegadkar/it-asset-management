import { prisma } from '../config/db.js';

export type DepreciationMethod = 'STRAIGHT_LINE' | 'DECLINING_BALANCE';

export interface AssetDepreciationRow {
  id: string;
  assetId: string;
  assetTag: string;
  name: string;
  status: string;
  categoryName: string;
  departmentName: string;
  purchaseDate: Date;
  purchaseCost: number;
  expectedLifeYears: number;
  salvageValue: number;
  method: DepreciationMethod;
  elapsedMonths: number;
  remainingMonths: number;
  monthlyDepreciation: number;
  annualDepreciation: number;
  accumulatedDepreciation: number;
  netBookValue: number;
  depreciationPercent: number;
  fullyDepreciated: boolean;
}

export interface DepreciationPortfolioReport {
  method: DepreciationMethod;
  salvageRate: number;
  asOfDate: string;
  summary: {
    assetCount: number;
    totalPurchaseCost: number;
    totalSalvageValue: number;
    totalAccumulatedDepreciation: number;
    totalNetBookValue: number;
    fullyDepreciatedCount: number;
  };
  assets: AssetDepreciationRow[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Computes elapsed whole months between two dates (clamped at 0).
 */
function monthsBetween(start: Date, end: Date): number {
  if (end <= start) return 0;
  const years = end.getFullYear() - start.getFullYear();
  const months = end.getMonth() - start.getMonth();
  const dayAdjustment = end.getDate() < start.getDate() ? -1 : 0;
  return Math.max(0, years * 12 + months + dayAdjustment);
}

/**
 * Computes depreciation and current Net Book Value (NBV) for a single asset.
 */
export function computeAssetDepreciation(
  asset: {
    id: string;
    assetId: string;
    assetTag: string;
    name: string;
    status: string;
    purchaseCost?: number | null;
    purchaseDate?: Date | string | null;
    expectedLifeYears?: number | null;
    disposalValue?: number | null;
    createdAt: Date | string;
    category?: { name: string } | null;
    department?: { name: string } | null;
  },
  opts?: { method?: DepreciationMethod; salvageRate?: number; asOfDate?: Date }
): AssetDepreciationRow {
  const method: DepreciationMethod = opts?.method === 'DECLINING_BALANCE' ? 'DECLINING_BALANCE' : 'STRAIGHT_LINE';
  const salvageRate = Math.min(0.9, Math.max(0, opts?.salvageRate ?? 0.1));
  const asOfDate = opts?.asOfDate || new Date();

  const cost = Math.max(0, Number(asset.purchaseCost) || 0);
  const lifeYears = Math.max(1, Math.min(50, Number(asset.expectedLifeYears) || 3));
  const totalMonths = lifeYears * 12;
  const startRaw = asset.purchaseDate || asset.createdAt;
  const startDate = startRaw instanceof Date ? startRaw : new Date(startRaw);
  const elapsedMonths = Math.min(totalMonths, monthsBetween(startDate, asOfDate));
  const remainingMonths = Math.max(0, totalMonths - elapsedMonths);

  const salvageValue = round2(cost * salvageRate);
  const depreciableBase = Math.max(0, round2(cost - salvageValue));

  let accumulatedDepreciation = 0;
  let monthlyDepreciation = 0;

  if (cost > 0 && depreciableBase > 0) {
    if (method === 'STRAIGHT_LINE') {
      monthlyDepreciation = round2(depreciableBase / totalMonths);
      accumulatedDepreciation = elapsedMonths >= totalMonths
        ? depreciableBase
        : Math.min(depreciableBase, round2((depreciableBase / totalMonths) * elapsedMonths));
    } else {
      // Double-declining balance (200% of straight-line annual rate, monthly stepped, floored at salvage)
      const monthlyRate = Math.min(0.5, 2 / totalMonths);
      let book = cost;
      let lastMonthDep = 0;
      for (let m = 0; m < elapsedMonths; m++) {
        if (book <= salvageValue) {
          lastMonthDep = 0;
          break;
        }
        const dep = Math.min(book - salvageValue, book * monthlyRate);
        book -= dep;
        lastMonthDep = dep;
      }
      accumulatedDepreciation = Math.min(depreciableBase, round2(cost - book));
      monthlyDepreciation = remainingMonths > 0 && book > salvageValue
        ? round2(Math.min(book - salvageValue, book * monthlyRate))
        : round2(lastMonthDep);
    }
  }

  const netBookValue = Math.max(0, round2(cost - accumulatedDepreciation));
  const depreciationPercent = cost > 0 ? round2((accumulatedDepreciation / cost) * 100) : 0;

  return {
    id: asset.id,
    assetId: asset.assetId,
    assetTag: asset.assetTag,
    name: asset.name,
    status: asset.status,
    categoryName: asset.category?.name || 'General',
    departmentName: asset.department?.name || 'Unassigned',
    purchaseDate: startDate,
    purchaseCost: round2(cost),
    expectedLifeYears: lifeYears,
    salvageValue,
    method,
    elapsedMonths,
    remainingMonths,
    monthlyDepreciation,
    annualDepreciation: round2(monthlyDepreciation * 12),
    accumulatedDepreciation,
    netBookValue,
    depreciationPercent,
    fullyDepreciated: cost > 0 && (netBookValue <= salvageValue || remainingMonths === 0),
  };
}

export class DepreciationService {
  /**
   * Computes fleet-wide depreciation and Net Book Value ledger.
   */
  static async getPortfolioReport(filters?: {
    method?: string;
    salvageRate?: number;
    categoryId?: string;
    departmentId?: string;
    includeDisposed?: boolean;
  }): Promise<DepreciationPortfolioReport> {
    const method: DepreciationMethod = filters?.method?.toUpperCase() === 'DECLINING_BALANCE' ? 'DECLINING_BALANCE' : 'STRAIGHT_LINE';
    const salvageRate = filters?.salvageRate !== undefined && !Number.isNaN(filters.salvageRate)
      ? Math.min(0.9, Math.max(0, Number(filters.salvageRate)))
      : 0.1;

    const where: any = {};
    if (!filters?.includeDisposed) {
      where.isArchived = false;
    }
    if (filters?.categoryId) where.categoryId = filters.categoryId;
    if (filters?.departmentId) where.departmentId = filters.departmentId;

    const assets = await prisma.asset.findMany({
      where,
      include: { category: true, department: true },
      orderBy: { assetId: 'asc' },
    });

    const asOfDate = new Date();
    const rows = assets.map((a) => computeAssetDepreciation(a, { method, salvageRate, asOfDate }));

    const summary = {
      assetCount: rows.length,
      totalPurchaseCost: round2(rows.reduce((s, r) => s + r.purchaseCost, 0)),
      totalSalvageValue: round2(rows.reduce((s, r) => s + r.salvageValue, 0)),
      totalAccumulatedDepreciation: round2(rows.reduce((s, r) => s + r.accumulatedDepreciation, 0)),
      totalNetBookValue: round2(rows.reduce((s, r) => s + r.netBookValue, 0)),
      fullyDepreciatedCount: rows.filter((r) => r.fullyDepreciated).length,
    };

    return {
      method,
      salvageRate,
      asOfDate: asOfDate.toISOString(),
      summary,
      assets: rows,
    };
  }
}
