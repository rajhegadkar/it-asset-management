import { prisma } from '../config/db.js';
import { ExcelService } from '../utils/excelService.js';
import { AssetService } from './assetService.js';

export interface ImportResult {
  totalProcessed: number;
  successCount: number;
  failedCount: number;
  errors: Array<{ row: number; identifier?: string; reason: string }>;
  createdRecords: any[];
}

/** Spreadsheet cells can be numbers, dates or strings; normalise to a trimmed string or undefined. */
function str(v: any): string | undefined {
  if (v === undefined || v === null) return undefined;
  const t = String(v).trim();
  return t === '' ? undefined : t;
}

/** Excel stores dates as serial numbers; convert to YYYY-MM-DD. */
function dateStr(v: any): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v === 'number' && v > 20000 && v < 80000) {
    return new Date(Math.round((v - 25569) * 86400 * 1000)).toISOString().slice(0, 10);
  }
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
}

export class ImportExportService {
  /**
   * Import Assets from parsed Excel/CSV data rows
   */
  static async importAssets(rows: any[], user?: any): Promise<ImportResult> {
    const result: ImportResult = {
      totalProcessed: rows.length,
      successCount: 0,
      failedCount: 0,
      errors: [],
      createdRecords: [],
    };

    const categories = await prisma.category.findMany();
    const catCodeMap = new Map(categories.map((c) => [c.code.toUpperCase(), c.id]));
    const catNameMap = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));

    const departments = await prisma.department.findMany();
    const deptMap = new Map(departments.map((d) => [d.code.toUpperCase(), d.id]));

    const locations = await prisma.location.findMany();
    const locMap = new Map(locations.map((l) => [l.code.toUpperCase(), l.id]));

    const vendors = await prisma.vendor.findMany();
    const vendorMap = new Map(vendors.map((v) => [v.code.toUpperCase(), v.id]));

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2; // header is row 1
      const row = rows[i];

      const name = String(row['Asset Name'] || row['name'] || row['Name'] || '').trim();
      const serialNumber = String(row['Serial Number'] || row['serialNumber'] || row['Serial'] || '').trim();
      const catIdentifier = String(row['Category Code'] || row['Category'] || '').trim();

      if (!name || !serialNumber) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: serialNumber || 'N/A',
          reason: 'Missing mandatory fields: Asset Name and Serial Number are required.',
        });
        continue;
      }

      // Resolve Category ID
      let categoryId = catCodeMap.get(catIdentifier.toUpperCase()) || catNameMap.get(catIdentifier.toLowerCase());
      // No silent fallback: an unknown category used to drop the asset into whatever category came first
      if (!categoryId) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: serialNumber,
          reason: catIdentifier ? `Category "${catIdentifier}" not recognized. Use a category code from Settings > Categories.` : 'Category Code is required.',
        });
        continue;
      }

      // Check duplicates
      const existing = await prisma.asset.findFirst({
        where: { serialNumber },
      });

      if (existing) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: serialNumber,
          reason: `Duplicate Serial Number "${serialNumber}" already exists in inventory.`,
        });
        continue;
      }

      try {
        const deptCode = String(row['Department Code'] || row['Department'] || '').trim().toUpperCase();
        const locCode = String(row['Location Code'] || row['Location'] || '').trim().toUpperCase();
        const vndCode = String(row['Vendor Code'] || row['Vendor'] || '').trim().toUpperCase();

        const created = await AssetService.createAsset(
          {
            name,
            serialNumber,
            categoryId,
            customAssetId: str(row['Asset ID']),
            assetTag: str(row['Asset Tag']),
            status: (str(row['Status']) || 'AVAILABLE').toUpperCase(),
            condition: (str(row['Condition']) || 'GOOD').toUpperCase(),
            manufacturer: str(row['Manufacturer']),
            model: str(row['Model']),
            departmentId: deptMap.get(deptCode),
            locationId: locMap.get(locCode),
            vendorId: vendorMap.get(vndCode),
            purchaseCost: row['Purchase Cost'] !== '' && row['Purchase Cost'] != null && !Number.isNaN(Number(row['Purchase Cost'])) ? Number(row['Purchase Cost']) : undefined,
            poNumber: str(row['PO Number']),
            warrantyStart: dateStr(row['Warranty Start']),
            warrantyEnd: dateStr(row['Warranty End']),
            operatingSystem: str(row['Operating System']),
            cpu: str(row['CPU']),
            ram: str(row['RAM']),
            storage: str(row['Storage']),
          },
          user
        );

        result.successCount++;
        result.createdRecords.push(created.assetId);
      } catch (err: any) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: serialNumber,
          reason: err.message || 'Creation failed due to database constraint.',
        });
      }
    }

    return result;
  }

  /**
   * Import Employees from parsed Excel/CSV data rows
   */
  static async importEmployees(rows: any[], user?: any): Promise<ImportResult> {
    const result: ImportResult = {
      totalProcessed: rows.length,
      successCount: 0,
      failedCount: 0,
      errors: [],
      createdRecords: [],
    };

    const departments = await prisma.department.findMany();
    const deptMap = new Map(departments.map((d) => [d.code.toUpperCase(), d.id]));

    const locations = await prisma.location.findMany();
    const locMap = new Map(locations.map((l) => [l.code.toUpperCase(), l.id]));

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2;
      const row = rows[i];

      const employeeId = String(row['Employee ID'] || row['employeeId'] || '').trim();
      const firstName = String(row['First Name'] || row['firstName'] || '').trim();
      const lastName = String(row['Last Name'] || row['lastName'] || '').trim();
      const email = String(row['Email'] || row['email'] || '').trim().toLowerCase();
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: employeeId || 'N/A', reason: `Invalid e-mail address "${email}".` });
        continue;
      }

      if (!employeeId || !firstName || !email) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: employeeId || 'N/A',
          reason: 'Employee ID, First Name, and Email are mandatory.',
        });
        continue;
      }

      const existing = await prisma.employee.findFirst({
        where: { OR: [{ employeeId }, { email }] },
      });

      if (existing) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: employeeId,
          reason: `Employee with ID "${employeeId}" or Email "${email}" already exists.`,
        });
        continue;
      }

      try {
        const deptCode = String(row['Department Code'] || '').trim().toUpperCase();
        const locCode = String(row['Location Code'] || '').trim().toUpperCase();

        const created = await prisma.employee.create({
          data: {
            employeeId,
            firstName,
            lastName,
            email,
            phone: str(row['Phone']),
            designation: str(row['Designation']),
            departmentId: deptMap.get(deptCode),
            locationId: locMap.get(locCode),
            costCenter: str(row['Cost Center']),
            employmentStatus: (str(row['Status']) || 'ACTIVE').toUpperCase(),
            organizationId: user?.organizationId || null,
          },
        });

        result.successCount++;
        result.createdRecords.push(created.employeeId);
      } catch (err: any) {
        result.failedCount++;
        result.errors.push({
          row: rowNum,
          identifier: employeeId,
          reason: err.message || 'Database error occurred.',
        });
      }
    }

    return result;
  }

  /**
   * Import Vendors from parsed Excel/CSV data rows matching getVendorTemplateBuffer()
   */
  static async importVendors(rows: any[], user?: any): Promise<ImportResult> {
    const result: ImportResult = {
      totalProcessed: rows.length,
      successCount: 0,
      failedCount: 0,
      errors: [],
      createdRecords: [],
    };

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2;
      const row = rows[i];
      const name = String(row['Vendor Name'] || row['name'] || row['Name'] || '').trim();
      const rawCode = String(row['Vendor Code'] || row['code'] || row['Code'] || '').trim().toUpperCase();

      if (!name) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: rawCode || 'N/A', reason: 'Vendor Name is mandatory.' });
        continue;
      }

      const code = rawCode || `VND-${name.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'GEN'}-${i + 1}`;
      const existing = await prisma.vendor.findFirst({ where: { code } });
      if (existing) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: code, reason: `Vendor code "${code}" already exists.` });
        continue;
      }

      try {
        const created = await prisma.vendor.create({
          data: {
            name,
            code,
            contactPerson: str(row['Contact Person'] || row['contactPerson']),
            email: str(row['Email'] || row['email']),
            phone: str(row['Phone'] || row['phone']),
            address: str(row['Address'] || row['address']),
            website: str(row['Website'] || row['website']),
            taxId: str(row['Tax ID'] || row['taxId']),
            paymentTerms: str(row['Payment Terms'] || row['paymentTerms']),
            organizationId: user?.organizationId || null,
          },
        });
        result.successCount++;
        result.createdRecords.push(created.code);
      } catch (err: any) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: code, reason: err.message || 'Database error occurred.' });
      }
    }

    return result;
  }

  /**
   * Import Locations from parsed Excel/CSV data rows matching getLocationTemplateBuffer()
   */
  static async importLocations(rows: any[], user?: any): Promise<ImportResult> {
    const result: ImportResult = {
      totalProcessed: rows.length,
      successCount: 0,
      failedCount: 0,
      errors: [],
      createdRecords: [],
    };

    const existingLocs = await prisma.location.findMany();
    const locMap = new Map(existingLocs.map((l) => [l.code.toUpperCase(), l.id]));

    for (let i = 0; i < rows.length; i++) {
      const rowNum = i + 2;
      const row = rows[i];
      const name = String(row['Location Name'] || row['name'] || row['Name'] || '').trim();
      const rawCode = String(row['Location Code'] || row['code'] || row['Code'] || '').trim().toUpperCase();

      if (!name) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: rawCode || 'N/A', reason: 'Location Name is mandatory.' });
        continue;
      }

      const code = rawCode || `LOC-${name.replace(/[^A-Z0-9]/gi, '').slice(0, 6).toUpperCase() || 'SITE'}-${i + 1}`;
      if (locMap.has(code)) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: code, reason: `Location code "${code}" already exists.` });
        continue;
      }

      const parentCode = String(row['Parent Code'] || row['parentCode'] || '').trim().toUpperCase();
      const parentId = parentCode ? locMap.get(parentCode) : undefined;
      if (parentCode && !parentId) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: code, reason: `Parent location code "${parentCode}" not found.` });
        continue;
      }

      try {
        const created = await prisma.location.create({
          data: {
            name,
            code,
            type: (str(row['Type'] || row['type']) || 'OFFICE').toUpperCase(),
            parentId: parentId || null,
            address: str(row['Address'] || row['address']),
            organizationId: user?.organizationId || null,
          },
        });
        locMap.set(created.code.toUpperCase(), created.id);
        result.successCount++;
        result.createdRecords.push(created.code);
      } catch (err: any) {
        result.failedCount++;
        result.errors.push({ row: rowNum, identifier: code, reason: err.message || 'Database error occurred.' });
      }
    }

    return result;
  }
}
