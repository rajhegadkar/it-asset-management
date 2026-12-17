import fs from 'fs';
import { Request, Response, NextFunction } from 'express';
import { AttachmentService } from '../services/attachmentService.js';
import { ApiResponse } from '../utils/apiResponse.js';
import { logAuditEvent } from '../middlewares/audit.js';

export class AttachmentController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const entityType = AttachmentService.normalizeEntityType(req.params.entityType);
      const list = await AttachmentService.listForEntity(entityType, req.params.entityId, req.user!);
      return ApiResponse.success(res, list, 'Attachments retrieved');
    } catch (error) {
      next(error);
    }
  }

  static async upload(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        return ApiResponse.error(res, 'Attachment file is required', 400, 'FILE_REQUIRED');
      }
      const entityType = AttachmentService.normalizeEntityType(req.params.entityType);
      const created = await AttachmentService.createFromUpload(entityType, req.params.entityId, req.file, req.user!);
      void logAuditEvent({
        action: 'CREATE',
        entity: 'Attachment',
        entityId: created.id,
        newValues: { entityType, entityId: req.params.entityId, originalName: created.originalName, fileSize: created.fileSize },
        req,
      });
      return ApiResponse.success(res, created, 'Attachment uploaded successfully', 201);
    } catch (error) {
      // Remove orphan uploaded file if access validation fails after multer saved it
      if (req.file?.path) {
        fs.promises.unlink(req.file.path).catch(() => undefined);
      }
      next(error);
    }
  }

  static async download(req: Request, res: Response, next: NextFunction) {
    try {
      const { attachment, diskPath } = await AttachmentService.getAttachmentForDownload(req.params.id, req.user!);
      const inline = req.query.inline === 'true' && /^(image\/|application\/pdf$)/.test(attachment.mimeType);
      res.setHeader('Content-Type', attachment.mimeType || 'application/octet-stream');
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${attachment.originalName.replace(/"/g, '')}"`
      );
      return res.sendFile(diskPath);
    } catch (error) {
      next(error);
    }
  }

  static async remove(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await AttachmentService.deleteAttachment(req.params.id, req.user!);
      void logAuditEvent({ action: 'DELETE', entity: 'Attachment', entityId: req.params.id, req });
      return ApiResponse.success(res, result, 'Attachment deleted');
    } catch (error) {
      next(error);
    }
  }
}
