import fs from 'fs';
import path from 'path';
import { prisma } from '../config/db.js';
import { env } from '../config/env.js';

export const ALLOWED_ATTACHMENT_ENTITIES = ['ASSET', 'TICKET', 'MAINTENANCE', 'LICENSE'] as const;
export type AttachmentEntityType = (typeof ALLOWED_ATTACHMENT_ENTITIES)[number];

/**
 * Safely resolves a stored filename inside env.UPLOAD_DIR, blocking directory traversal.
 */
export function resolveUploadFilePath(storedPathOrName: string): string {
  const uploadRoot = path.resolve(env.UPLOAD_DIR);
  const safeName = path.basename(storedPathOrName);
  const resolved = path.resolve(uploadRoot, safeName);
  if (resolved !== uploadRoot && !resolved.startsWith(uploadRoot + path.sep)) {
    throw { statusCode: 400, message: 'Invalid attachment file path', code: 'INVALID_PATH' };
  }
  return resolved;
}

export class AttachmentService {
  static normalizeEntityType(raw: string): AttachmentEntityType {
    const upper = String(raw || '').trim().toUpperCase() as AttachmentEntityType;
    if (!ALLOWED_ATTACHMENT_ENTITIES.includes(upper)) {
      throw {
        statusCode: 400,
        message: `Unsupported attachment entity "${raw}". Allowed: ${ALLOWED_ATTACHMENT_ENTITIES.join(', ')}`,
        code: 'INVALID_ENTITY',
      };
    }
    return upper;
  }

  /**
   * Verifies target entity exists and checks ownership when an employee accesses a ticket attachment.
   */
  static async assertEntityAccess(
    entityType: AttachmentEntityType,
    entityId: string,
    user: { roleName: string; employeeId?: string | null }
  ) {
    const staff = ['SUPER_ADMIN', 'IT_ADMIN', 'SUPPORT_ENGINEER'].includes(user.roleName);
    const admin = ['SUPER_ADMIN', 'IT_ADMIN'].includes(user.roleName);

    if (entityType === 'ASSET') {
      if (!staff) throw { statusCode: 403, message: 'Staff role required for asset attachments', code: 'FORBIDDEN' };
      const exists = await prisma.asset.findUnique({ where: { id: entityId }, select: { id: true } });
      if (!exists) throw { statusCode: 404, message: 'Asset not found', code: 'NOT_FOUND' };
      return;
    }

    if (entityType === 'MAINTENANCE') {
      if (!staff) throw { statusCode: 403, message: 'Staff role required for maintenance attachments', code: 'FORBIDDEN' };
      const exists = await prisma.maintenanceRecord.findUnique({ where: { id: entityId }, select: { id: true } });
      if (!exists) throw { statusCode: 404, message: 'Maintenance record not found', code: 'NOT_FOUND' };
      return;
    }

    if (entityType === 'LICENSE') {
      if (!admin) throw { statusCode: 403, message: 'Admin role required for license attachments', code: 'FORBIDDEN' };
      const exists = await prisma.softwareLicense.findUnique({ where: { id: entityId }, select: { id: true } });
      if (!exists) throw { statusCode: 404, message: 'Software license not found', code: 'NOT_FOUND' };
      return;
    }

    // TICKET: IT staff OR requester owning the ticket
    const ticket = await prisma.ticket.findUnique({ where: { id: entityId }, select: { id: true, requesterId: true } });
    if (!ticket) throw { statusCode: 404, message: 'Ticket not found', code: 'NOT_FOUND' };
    if (!staff && (!user.employeeId || ticket.requesterId !== user.employeeId)) {
      throw { statusCode: 403, message: 'You can only access attachments on your own tickets.', code: 'FORBIDDEN' };
    }
  }

  static async listForEntity(
    entityType: AttachmentEntityType,
    entityId: string,
    user: { roleName: string; employeeId?: string | null }
  ) {
    await this.assertEntityAccess(entityType, entityId, user);
    return prisma.attachment.findMany({
      where: { entityType, entityId },
      orderBy: { createdAt: 'desc' },
    });
  }

  static async createFromUpload(
    entityType: AttachmentEntityType,
    entityId: string,
    file: Express.Multer.File,
    user: { id: string; roleName: string; employeeId?: string | null }
  ) {
    await this.assertEntityAccess(entityType, entityId, user);
    const storedName = path.basename(file.filename || file.path);

    return prisma.attachment.create({
      data: {
        entityType,
        entityId,
        fileName: storedName,
        originalName: path.basename(file.originalname),
        mimeType: file.mimetype || 'application/octet-stream',
        fileSize: file.size || 0,
        filePath: storedName,
        uploadedById: user.id,
      },
    });
  }

  static async getAttachmentForDownload(
    id: string,
    user: { roleName: string; employeeId?: string | null }
  ) {
    const attachment = await prisma.attachment.findUnique({ where: { id } });
    if (!attachment) throw { statusCode: 404, message: 'Attachment not found', code: 'NOT_FOUND' };

    const entityType = this.normalizeEntityType(attachment.entityType);
    await this.assertEntityAccess(entityType, attachment.entityId, user);

    const diskPath = resolveUploadFilePath(attachment.filePath);
    if (!fs.existsSync(diskPath)) {
      throw { statusCode: 404, message: 'Attachment file is no longer present on disk', code: 'FILE_MISSING' };
    }
    return { attachment, diskPath };
  }

  static async deleteAttachment(
    id: string,
    user: { id: string; roleName: string; employeeId?: string | null }
  ) {
    const attachment = await prisma.attachment.findUnique({ where: { id } });
    if (!attachment) throw { statusCode: 404, message: 'Attachment not found', code: 'NOT_FOUND' };

    const entityType = this.normalizeEntityType(attachment.entityType);
    await this.assertEntityAccess(entityType, attachment.entityId, user);

    // Non-staff employees may only delete attachments they personally uploaded
    const staff = ['SUPER_ADMIN', 'IT_ADMIN', 'SUPPORT_ENGINEER'].includes(user.roleName);
    if (!staff && attachment.uploadedById !== user.id) {
      throw { statusCode: 403, message: 'You can only remove attachments you uploaded.', code: 'FORBIDDEN' };
    }

    const diskPath = resolveUploadFilePath(attachment.filePath);
    await prisma.attachment.delete({ where: { id } });
    if (fs.existsSync(diskPath)) {
      fs.promises.unlink(diskPath).catch(() => undefined);
    }
    return { deleted: true, id };
  }
}
