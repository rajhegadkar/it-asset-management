import request from 'supertest';
import { app } from '../src/app.js';
import { prisma } from '../src/config/db.js';
import { computeAssetDepreciation } from '../src/services/depreciationService.js';
import { resolveUploadFilePath } from '../src/services/attachmentService.js';

const login = async (email: string, password: string) => {
  const res = await request(app).post('/api/v1/auth/login').send({ emailOrUsername: email, password });
  if (!res.body?.data?.accessToken) throw new Error(`login failed for ${email}: ${JSON.stringify(res.body)}`);
  return res.body.data as { accessToken: string; user: any };
};

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

describe('v3.0 Tier-1 Fixes & Enterprise Capabilities Suite', () => {
  let admin: string;
  let itAdmin: string;
  let john: { accessToken: string; user: any };
  let sarah: { accessToken: string; user: any };
  let categoryId: string;

  const createdIds: {
    assets: string[];
    employees: string[];
    tickets: string[];
    maintenance: string[];
    licenses: string[];
    consumables: string[];
    vendors: string[];
    locations: string[];
    attachments: string[];
  } = {
    assets: [],
    employees: [],
    tickets: [],
    maintenance: [],
    licenses: [],
    consumables: [],
    vendors: [],
    locations: [],
    attachments: [],
  };

  beforeAll(async () => {
    await prisma.$connect();
    admin = (await login('admin@acme-corp.com', 'Admin@123456')).accessToken;
    itAdmin = (await login('itadmin@acme-corp.com', 'Admin@123456')).accessToken;
    john = await login('john.doe@acme-corp.com', 'User@123456');
    sarah = await login('sarah.connor@acme-corp.com', 'User@123456');
    categoryId = (await prisma.category.findFirst())!.id;
  });

  afterAll(async () => {
    await request(app).put('/api/v1/customization/features').set(auth(admin)).send({ require2faAllAdmins: false });
    if (createdIds.attachments.length) {
      await prisma.attachment.deleteMany({ where: { id: { in: createdIds.attachments } } }).catch(() => {});
    }
    if (createdIds.tickets.length) {
      await prisma.ticket.deleteMany({ where: { id: { in: createdIds.tickets } } }).catch(() => {});
    }
    if (createdIds.maintenance.length) {
      await prisma.maintenanceRecord.deleteMany({ where: { id: { in: createdIds.maintenance } } }).catch(() => {});
    }
    if (createdIds.licenses.length) {
      await prisma.softwareLicense.deleteMany({ where: { id: { in: createdIds.licenses } } }).catch(() => {});
    }
    if (createdIds.consumables.length) {
      await prisma.consumable.deleteMany({ where: { id: { in: createdIds.consumables } } }).catch(() => {});
    }
    if (createdIds.assets.length) {
      await prisma.asset.deleteMany({ where: { id: { in: createdIds.assets } } }).catch(() => {});
    }
    if (createdIds.employees.length) {
      await prisma.employee.deleteMany({ where: { id: { in: createdIds.employees } } }).catch(() => {});
    }
    if (createdIds.vendors.length) {
      await prisma.vendor.deleteMany({ where: { code: { in: createdIds.vendors } } }).catch(() => {});
    }
    if (createdIds.locations.length) {
      await prisma.location.deleteMany({ where: { code: { in: createdIds.locations } } }).catch(() => {});
    }
    await prisma.$disconnect();
  });

  describe('1. Fleet Valuation & Asset Depreciation / NBV Ledger', () => {
    it('returns full-fleet totalValuation even when paginated to limit=1', async () => {
      const res = await request(app).get('/api/v1/assets?page=1&limit=1').set(auth(admin));
      expect(res.status).toBe(200);
      expect(typeof res.body.pagination.totalValuation).toBe('number');

      const agg = await prisma.asset.aggregate({ where: { isArchived: false }, _sum: { purchaseCost: true } });
      expect(res.body.pagination.totalValuation).toBe(agg._sum.purchaseCost || 0);
    });

    it('calculates Straight-Line and Double-Declining NBV accurately', () => {
      const twoYearsAgo = new Date();
      twoYearsAgo.setFullYear(twoYearsAgo.getFullYear() - 2);
      const sln = computeAssetDepreciation(
        {
          id: 'a1',
          assetId: 'IT-001',
          assetTag: 'TAG-001',
          name: 'Workstation',
          status: 'AVAILABLE',
          purchaseCost: 2000,
          expectedLifeYears: 4,
          purchaseDate: twoYearsAgo,
          createdAt: twoYearsAgo,
        },
        { method: 'STRAIGHT_LINE', salvageRate: 0.1 }
      );
      // 10% salvage = 200, depreciable = 1800 over 4 years = 450/yr -> after 2 yrs accum = 900, NBV = 1100
      expect(sln.salvageValue).toBe(200);
      expect(sln.accumulatedDepreciation).toBe(900);
      expect(sln.netBookValue).toBe(1100);

      const ddb = computeAssetDepreciation(
        {
          id: 'a1',
          assetId: 'IT-001',
          assetTag: 'TAG-001',
          name: 'Workstation',
          status: 'AVAILABLE',
          purchaseCost: 2000,
          expectedLifeYears: 4,
          purchaseDate: twoYearsAgo,
          createdAt: twoYearsAgo,
        },
        { method: 'DECLINING_BALANCE', salvageRate: 0.1 }
      );
      expect(ddb.accumulatedDepreciation).toBeGreaterThan(sln.accumulatedDepreciation);
      expect(ddb.netBookValue).toBeGreaterThanOrEqual(ddb.salvageValue);
    });

    it('exposes /reports/depreciation, XLSX export, and per-asset NBV on GET /assets/:id', async () => {
      const rep = await request(app).get('/api/v1/reports/depreciation?method=STRAIGHT_LINE').set(auth(admin));
      expect(rep.status).toBe(200);
      expect(rep.body.data.summary.assetCount).toBeGreaterThan(0);

      const exp = await request(app).get('/api/v1/reports/export?entity=depreciation&format=xlsx').set(auth(admin));
      expect(exp.status).toBe(200);

      const asset = await prisma.asset.findFirst({ where: { isArchived: false } });
      const detail = await request(app).get(`/api/v1/assets/${asset!.id}`).set(auth(admin));
      expect(detail.status).toBe(200);
      expect(detail.body.data.depreciation).toBeDefined();
      expect(typeof detail.body.data.depreciation.netBookValue).toBe('number');
    });
  });

  describe('2. Custom Fields Persistence on All Non-Asset Entities', () => {
    it('persists customFields across Employee, Ticket, Maintenance, License, and Consumable', async () => {
      const uid = Date.now();

      // Employee
      const empRes = await request(app)
        .post('/api/v1/employees')
        .set(auth(admin))
        .send({
          employeeId: `EMP-CF-${uid}`,
          firstName: 'Custom',
          lastName: 'Fielder',
          email: `cf.${uid}@acme-corp.com`,
          customFields: { slackHandle: '@cfielder', securityClearance: 'L2' },
        });
      expect(empRes.status).toBe(201);
      createdIds.employees.push(empRes.body.data.id);
      expect(empRes.body.data.customFields).toContain('@cfielder');

      // Asset for Maintenance + Ticket
      const astRes = await request(app)
        .post('/api/v1/assets')
        .set(auth(admin))
        .send({ name: `CF Asset ${uid}`, categoryId, serialNumber: `SN-CF-${uid}` });
      expect(astRes.status).toBe(201);
      createdIds.assets.push(astRes.body.data.id);

      // Ticket
      const tktRes = await request(app)
        .post('/api/v1/tickets')
        .set(auth(john.accessToken))
        .send({
          subject: `CF Ticket ${uid}`,
          description: 'Testing customFields retention on ticket',
          customFields: { businessImpact: 'EXECUTIVE' },
        });
      expect(tktRes.status).toBe(201);
      createdIds.tickets.push(tktRes.body.data.id);
      expect(tktRes.body.data.customFields).toContain('EXECUTIVE');

      // Maintenance
      const mntRes = await request(app)
        .post('/api/v1/maintenance')
        .set(auth(admin))
        .send({
          assetId: astRes.body.data.id,
          maintenanceType: 'PREVENTIVE',
          issue: 'Check thermal paste',
          customFields: { rmaNumber: `RMA-${uid}` },
        });
      expect(mntRes.status).toBe(201);
      createdIds.maintenance.push(mntRes.body.data.id);
      expect(mntRes.body.data.customFields).toContain(`RMA-${uid}`);

      // License
      const licRes = await request(app)
        .post('/api/v1/licenses')
        .set(auth(admin))
        .send({
          softwareName: `CF App ${uid}`,
          quantityPurchased: 3,
          customFields: { costCenterCode: 'CC-900' },
        });
      expect(licRes.status).toBe(201);
      createdIds.licenses.push(licRes.body.data.id);
      expect(licRes.body.data.customFields).toContain('CC-900');

      // Consumable
      const consRes = await request(app)
        .post('/api/v1/consumables')
        .set(auth(admin))
        .send({
          name: `CF Toner ${uid}`,
          itemCode: `CF-TON-${uid}`,
          stockQuantity: 10,
          customFields: { shelfBin: 'B-12' },
        });
      expect(consRes.status).toBe(201);
      createdIds.consumables.push(consRes.body.data.id);
      expect(consRes.body.data.customFields).toContain('B-12');
    });
  });

  describe('3. Polymorphic Attachment Vault & Access Controls', () => {
    it('allows requester to attach/download/delete on own ticket, blocks other employees, and prevents path traversal', async () => {
      expect(() => resolveUploadFilePath('../../etc/passwd')).not.toThrow();
      // resolveUploadFilePath strips folder components via basename
      expect(resolveUploadFilePath('../../etc/passwd').endsWith('passwd')).toBe(true);

      const tRes = await request(app)
        .post('/api/v1/tickets')
        .set(auth(john.accessToken))
        .send({ subject: 'Attachment Probe', description: 'Uploading receipt' });
      expect(tRes.status).toBe(201);
      const tktId = tRes.body.data.id;
      createdIds.tickets.push(tktId);

      const upRes = await request(app)
        .post(`/api/v1/attachments/TICKET/${tktId}`)
        .set(auth(john.accessToken))
        .attach('file', Buffer.from('hello,csv\n1,2\n'), { filename: 'diag.csv', contentType: 'text/csv' });
      expect(upRes.status).toBe(201);
      const attId = upRes.body.data.id;
      createdIds.attachments.push(attId);

      // Sarah cannot view John's ticket attachment
      const sarahList = await request(app).get(`/api/v1/attachments/TICKET/${tktId}`).set(auth(sarah.accessToken));
      expect(sarahList.status).toBe(403);
      const sarahDl = await request(app).get(`/api/v1/attachments/file/${attId}`).set(auth(sarah.accessToken));
      expect(sarahDl.status).toBe(403);

      // John & Admin can download it
      const johnDl = await request(app).get(`/api/v1/attachments/file/${attId}`).set(auth(john.accessToken));
      expect(johnDl.status).toBe(200);
      expect(johnDl.text).toContain('hello,csv');

      const delRes = await request(app).delete(`/api/v1/attachments/${attId}`).set(auth(john.accessToken));
      expect(delRes.status).toBe(200);
    });
  });

  describe('4. Assignees, Vendor/Location Imports, Role Matrix, Reset & 2FA Gate', () => {
    it('returns assignable IT engineers at /tickets/assignees', async () => {
      const res = await request(app).get('/api/v1/tickets/assignees').set(auth(admin));
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThan(0);
    });

    it('imports vendors and locations via CSV upload', async () => {
      const tag = `IMP${Date.now().toString().slice(-5)}`;
      createdIds.vendors.push(`V-${tag}`);
      createdIds.locations.push(`L-${tag}`);

      const vRes = await request(app)
        .post('/api/v1/imports/upload/vendors')
        .set(auth(admin))
        .attach('file', Buffer.from(`Vendor Code,Vendor Name,Email\nV-${tag},Test Vendor ${tag},v@test.com\n`), {
          filename: 'vendors.csv',
          contentType: 'text/csv',
        });
      expect(vRes.status).toBe(200);
      expect(vRes.body.data.successCount).toBe(1);

      const lRes = await request(app)
        .post('/api/v1/imports/upload/locations')
        .set(auth(admin))
        .attach('file', Buffer.from(`Location Code,Location Name,Type\nL-${tag},Test Site ${tag},OFFICE\n`), {
          filename: 'locations.csv',
          contentType: 'text/csv',
        });
      expect(lRes.status).toBe(200);
      expect(lRes.body.data.successCount).toBe(1);
    });

    it('lists roles & updates RolePermission matrix cleanly', async () => {
      const rolesRes = await request(app).get('/api/v1/system/roles').set(auth(admin));
      expect(rolesRes.status).toBe(200);
      expect(rolesRes.body.data.roles.length).toBeGreaterThanOrEqual(4);
      expect(rolesRes.body.data.permissions.length).toBeGreaterThanOrEqual(10);

      const supportRole = rolesRes.body.data.roles.find((r: any) => r.name === 'SUPPORT_ENGINEER');
      const prevCodes = supportRole.permissionCodes || [];
      const updRes = await request(app)
        .put(`/api/v1/system/roles/${supportRole.id}/permissions`)
        .set(auth(admin))
        .send({ permissionCodes: ['assets:read', 'tickets:read', 'tickets:update'] });
      expect(updRes.status).toBe(200);
      expect(updRes.body.data.permissionCodes).toEqual(['assets:read', 'tickets:read', 'tickets:update']);

      // Restore original permissions
      await request(app).put(`/api/v1/system/roles/${supportRole.id}/permissions`).set(auth(admin)).send({ permissionCodes: prevCodes });
    });

    it('reset-defaults also resets Numbering schemes & Email templates', async () => {
      const snap = await request(app).get('/api/v1/customization/backup/export').set(auth(admin));
      expect(snap.status).toBe(200);
      await request(app).put('/api/v1/customization/numbering/ASSET_ID').set(auth(admin)).send({ prefix: 'TMPX', seqPadding: 4, pattern: '{PREFIX}-{SEQ:4}' });
      await request(app).post('/api/v1/customization/reset-defaults').set(auth(admin));
      const schemes = await request(app).get('/api/v1/customization/numbering').set(auth(admin));
      expect(schemes.status).toBe(200);
      expect(schemes.body.data.ASSET_ID.prefix).toBe('IT');
      await request(app).post('/api/v1/customization/backup/import').set(auth(admin)).send(snap.body.data);
    });

    it('generates QR data URL on /auth/setup-2fa and enforces require2faAllAdmins', async () => {
      const setup = await request(app)
        .post('/api/v1/auth/setup-2fa')
        .set(auth(itAdmin))
        .send({ currentPassword: 'Admin@123456' });
      expect(setup.status).toBe(200);
      expect(setup.body.data.qrCodeDataUrl).toMatch(/^data:image\/png;base64,/);

      await request(app).put('/api/v1/customization/features').set(auth(admin)).send({ require2faAllAdmins: true });
      const blocked = await request(app).get('/api/v1/assets').set(auth(itAdmin));
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('2FA_SETUP_REQUIRED');

      await request(app).put('/api/v1/customization/features').set(auth(admin)).send({ require2faAllAdmins: false });
      const allowedAgain = await request(app).get('/api/v1/assets').set(auth(itAdmin));
      expect(allowedAgain.status).toBe(200);
    });
  });
});
