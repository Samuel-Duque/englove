import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  AgeSegment,
  AnnouncementAttachmentKind,
  AnnouncementTargetScope,
  ApprovalStatus,
  Level,
  MediaAssetStatus,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { AnnouncementAttachmentsService } from '../src/announcements/announcement-attachments.service';
import { AnnouncementsService } from '../src/announcements/announcements.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MediaService } from '../src/media/media.service';
import { PendingSummaryService } from '../src/dashboard/pending-summary.service';
import { MailService } from '../src/mail/mail.service';
import { GroupsService } from '../src/groups/groups.service';
import { executeStudentDeleteCascade } from '../src/students/student-cascade.helper';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { RolesGuard } from '../src/common/guards/roles.guard';
import { AnnouncementsController } from '../src/announcements/announcements.controller';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import { Logger } from '@nestjs/common';

function buildMinimalPng(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write('IHDR', 12, 'ascii');
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  buf[24] = 8;
  buf[25] = 2;
  buf.write('IEND', 29, 'ascii');
  return buf;
}

function buildMinimalPdf(): Buffer {
  return Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n', 'utf8');
}

describe.skipIf(!isPostgresAvailable)(
  'SPEC-16 (ENG-216): Avisos de clase en PostgreSQL 18 + MinIO real',
  () => {
    const minioEndpoint = process.env.R2_ENDPOINT || 'http://127.0.0.1:9000';
    let minioLive = false;

    let prisma: PrismaService;
    let configService: ConfigService;
    let featureFlagsService: FeatureFlagsService;
    let attachmentsService: AnnouncementAttachmentsService;
    let announcementsService: AnnouncementsService;
    let groupsService: GroupsService;
    let maintenanceService: MaintenanceService;

    let orgAId: string;
    let orgBId: string;
    let teacherAId: string;
    let teacherBId: string;
    let groupAId: string;
    let groupBId: string;
    let groupOrgBId: string;
    let student1Id: string;
    let student1UserId: string;
    let student2Id: string;
    let student2UserId: string;
    let studentPendingId: string;
    let studentOrgBId: string;
    let studentOrgBUserId: string;

    const createdKeysToClean: string[] = [];

    beforeAll(async () => {
      try {
        const res = await fetch(`${minioEndpoint.replace(/\/$/, '')}/minio/health/live`, {
          signal: AbortSignal.timeout(2000),
        });
        minioLive = res.ok;
      } catch {
        minioLive = false;
      }

      prisma = new PrismaService();
      await prisma.$connect();

      configService = new ConfigService({
        APP_ENV: 'local',
        JWT_SECRET: 'spec16-test-jwt-secret-at-least-32-chars!',
        R2_ENDPOINT: minioEndpoint,
        R2_BUCKET_NAME: process.env.R2_BUCKET_NAME || 'upward-english-dev',
        R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID || 'minioadmin',
        R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY || 'minioadmin',
        R2_ACCOUNT_ID: 'local',
      });

      featureFlagsService = new FeatureFlagsService(prisma);
      attachmentsService = new AnnouncementAttachmentsService(prisma, configService);
      announcementsService = new AnnouncementsService(
        prisma,
        featureFlagsService,
        attachmentsService,
      );
      groupsService = new GroupsService(prisma);
      maintenanceService = new MaintenanceService(
        prisma,
        {} as GamificationService,
        {} as MediaService,
        featureFlagsService,
        {} as PendingSummaryService,
        {} as MailService,
        undefined,
        attachmentsService,
      );

      const passwordHash = await argon2.hash('Spec16Pass2026!', { type: argon2.argon2id });
      const suffix = randomUUID().slice(0, 8);

      const orgA = await prisma.organization.create({
        data: { name: `Org A ${suffix}`, slug: `spec16-org-a-${suffix}` },
      });
      const orgB = await prisma.organization.create({
        data: { name: `Org B ${suffix}`, slug: `spec16-org-b-${suffix}` },
      });
      orgAId = orgA.id;
      orgBId = orgB.id;

      for (const orgId of [orgAId, orgBId]) {
        await TenantContext.run({ organizationId: orgId }, async () => {
          await prisma.featureFlag.createMany({
            data: [
              {
                organization_id: orgId,
                key: 'games',
                enabled: true,
                config: {
                  passing_score: 3.0,
                  retention_days: 30,
                  pending_upload_ttl_days: 7,
                  ungraded_reminder_days: 3,
                },
              },
              { organization_id: orgId, key: 'extra_content', enabled: false, config: {} },
              { organization_id: orgId, key: 'announcements', enabled: true, config: {} },
            ],
          });
        });
      }

      await TenantContext.run({ organizationId: orgAId }, async () => {
        const tA = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Prof. Org A',
            email: `teacher-a-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
        });
        teacherAId = tA.id;

        const gA = await prisma.group.create({
          data: { organization_id: orgAId, name: 'Grupo A' },
        });
        const gB = await prisma.group.create({
          data: { organization_id: orgAId, name: 'Grupo B' },
        });
        groupAId = gA.id;
        groupBId = gB.id;

        const u1 = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Ana Kids',
            email: `ana-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.student,
          },
        });
        student1UserId = u1.id;
        const s1 = await prisma.student.create({
          data: {
            organization_id: orgAId,
            user_id: u1.id,
            birth_date: new Date('2017-01-10'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
        });
        student1Id = s1.id;
        await prisma.groupMembership.create({
          data: { organization_id: orgAId, group_id: groupAId, student_id: student1Id },
        });

        const u2 = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Luis Teens',
            email: `luis-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.student,
          },
        });
        student2UserId = u2.id;
        const s2 = await prisma.student.create({
          data: {
            organization_id: orgAId,
            user_id: u2.id,
            birth_date: new Date('2013-02-10'),
            age_segment: AgeSegment.teens,
            level: Level.B1,
            approval_status: ApprovalStatus.approved,
          },
        });
        student2Id = s2.id;
        await prisma.groupMembership.create({
          data: { organization_id: orgAId, group_id: groupBId, student_id: student2Id },
        });

        const uP = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Pedro Pendiente',
            email: `pedro-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.student,
          },
        });
        const sP = await prisma.student.create({
          data: {
            organization_id: orgAId,
            user_id: uP.id,
            birth_date: new Date('2016-05-05'),
            age_segment: AgeSegment.kids,
            approval_status: ApprovalStatus.pending_approval,
          },
        });
        studentPendingId = sP.id;
      });

      await TenantContext.run({ organizationId: orgBId }, async () => {
        const tB = await prisma.user.create({
          data: {
            organization_id: orgBId,
            name: 'Prof. Org B',
            email: `teacher-b-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
        });
        teacherBId = tB.id;

        const gOrgB = await prisma.group.create({
          data: { organization_id: orgBId, name: 'Grupo Org B' },
        });
        groupOrgBId = gOrgB.id;

        const uB = await prisma.user.create({
          data: {
            organization_id: orgBId,
            name: 'Sofia Org B',
            email: `sofia-${suffix}@spec16.local`,
            password_hash: passwordHash,
            role: Role.student,
          },
        });
        studentOrgBUserId = uB.id;
        const sB = await prisma.student.create({
          data: {
            organization_id: orgBId,
            user_id: uB.id,
            birth_date: new Date('2016-01-01'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
        });
        studentOrgBId = sB.id;
        await prisma.groupMembership.create({
          data: { organization_id: orgBId, group_id: groupOrgBId, student_id: studentOrgBId },
        });
      });
    });

    afterAll(async () => {
      for (const key of createdKeysToClean) {
        await attachmentsService.deleteFile(key).catch(() => {});
      }
      if (orgAId || orgBId) {
        await TenantContext.runBypass(async () => {
          const ids = [orgAId, orgBId].filter(Boolean);
          await prisma.announcementRead.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.announcementAttachment.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.announcementStudent.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.announcementGroup.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.announcement.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.groupMembership.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.group.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.student.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.user.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.featureFlag.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.scheduledJobRun.deleteMany({ where: { organization_id: { in: ids } } });
          await prisma.organization.deleteMany({ where: { id: { in: ids } } });
        });
      }
      await prisma.$disconnect();
    });

    it('SPEC-16 RF-2: crea aviso targeted deduplicado, excluye pending_approval y valida tenant/límites', async () => {
      await TenantContext.run({ organizationId: orgAId }, async () => {
        const created = await announcementsService.create(orgAId, teacherAId, {
          title: 'Traer cuaderno',
          body: 'Mañana revisamos vocabulario.',
          targetScope: AnnouncementTargetScope.targeted,
          groupIds: [groupAId, groupAId],
          studentIds: [student1Id, student1Id],
          links: [{ url: 'https://upwardenglish.app', label: 'Portal' }],
        });
        expect(created.totalRecipientsCount).toBe(1); // student1 deduplicado
        expect(created.targetGroups).toHaveLength(1);
        expect(created.targetStudents).toHaveLength(1);

        // targeted vacío -> 422 ANNOUNCEMENT_RECIPIENTS_REQUIRED
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Vacío',
            targetScope: AnnouncementTargetScope.targeted,
            groupIds: [],
            studentIds: [],
          }),
        ).rejects.toThrow(UnprocessableEntityException);

        // grupo ajeno (orgB) -> 404 NOT_FOUND
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Cross tenant',
            targetScope: AnnouncementTargetScope.targeted,
            groupIds: [groupOrgBId],
          }),
        ).rejects.toThrow(NotFoundException);

        // alumno pendiente -> 400 VALIDATION_ERROR
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Pendiente',
            targetScope: AnnouncementTargetScope.targeted,
            studentIds: [studentPendingId],
          }),
        ).rejects.toThrow(BadRequestException);

        // > 5 enlaces -> 422 ANNOUNCEMENT_LINKS_LIMIT
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Muchos links',
            targetScope: AnnouncementTargetScope.all,
            links: Array.from({ length: 6 }, (_, i) => ({ url: `https://example.com/${i}` })),
          }),
        ).rejects.toThrow(UnprocessableEntityException);

        // > 5 adjuntos -> 422 ANNOUNCEMENT_ATTACHMENTS_LIMIT
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Muchos adjuntos',
            targetScope: AnnouncementTargetScope.all,
            attachmentIds: Array.from({ length: 6 }, () => randomUUID()),
          }),
        ).rejects.toThrow(UnprocessableEntityException);

        // adjunto ajeno o inexistente -> 422 INVALID_ATTACHMENT_REFERENCE
        await expect(
          announcementsService.create(orgAId, teacherAId, {
            body: 'Adjunto inválido',
            targetScope: AnnouncementTargetScope.all,
            attachmentIds: [randomUUID()],
          }),
        ).rejects.toThrow(UnprocessableEntityException);

        // rol student bloqueado en endpoints docentes por RolesGuard (403)
        const rolesGuard = new RolesGuard(new Reflector());
        const studentCtx = new ExecutionContextHost(
          [{ user: { id: student1UserId, role: Role.student, organizationId: orgAId } }],
          AnnouncementsController,
          AnnouncementsController.prototype.create,
        );
        expect(() => rolesGuard.canActivate(studentCtx)).toThrow(ForbiddenException);

        // borrar grupo con aviso -> 409 GROUP_HAS_HISTORY
        await expect(groupsService.deleteGroup(orgAId, groupAId)).rejects.toThrow(
          ConflictException,
        );

        await announcementsService.remove(orgAId, created.id);
      });
    });

    it('SPEC-16 RF-3 y RF-4: subida real PDF/PNG a MinIO, magic bytes, rechazo HTML renombrado, firma inline/attachment y cron limpieza', async () => {
      expect(minioLive, 'MinIO local debe estar activo en 127.0.0.1:9000').toBe(true);

      await TenantContext.run({ organizationId: orgAId }, async () => {
        // 1. PDF válido
        const pdfBytes = buildMinimalPdf();
        const pdfPresign = await attachmentsService.createUploadUrl(orgAId, teacherAId, {
          originalFilename: '../guía clase "final".pdf',
          mimeType: 'application/pdf',
          sizeBytes: pdfBytes.length,
        });
        expect(pdfPresign.kind).toBe(AnnouncementAttachmentKind.pdf);
        const putPdf = await fetch(pdfPresign.uploadUrl, {
          method: 'PUT',
          headers: pdfPresign.requiredHeaders,
          body: new Uint8Array(pdfBytes),
        });
        expect(putPdf.ok).toBe(true);
        const pdfConfirmed = await attachmentsService.confirmUpload(orgAId, pdfPresign.attachmentId);
        expect(pdfConfirmed.status).toBe(MediaAssetStatus.ready);
        expect(pdfConfirmed.mimeType).toBe('application/pdf');
        expect(pdfConfirmed.originalFilename).not.toContain('..');
        expect(pdfConfirmed.originalFilename).not.toContain('"');

        // 2. PNG válido
        const pngBytes = buildMinimalPng(64, 64);
        const pngPresign = await attachmentsService.createUploadUrl(orgAId, teacherAId, {
          originalFilename: 'banner.png',
          mimeType: 'image/png',
          sizeBytes: pngBytes.length,
        });
        const putPng = await fetch(pngPresign.uploadUrl, {
          method: 'PUT',
          headers: pngPresign.requiredHeaders,
          body: new Uint8Array(pngBytes),
        });
        expect(putPng.ok).toBe(true);
        const pngConfirmed = await attachmentsService.confirmUpload(orgAId, pngPresign.attachmentId);
        expect(pngConfirmed.width).toBe(64);
        expect(pngConfirmed.height).toBe(64);

        // 3. HTML disfrazado de PDF -> 422 INVALID_ATTACHMENT_FORMAT y borra staging
        const fakePdf = Buffer.from('<html><script>alert(1)</script></html>', 'utf8');
        const fakePresign = await attachmentsService.createUploadUrl(orgAId, teacherAId, {
          originalFilename: 'malo.pdf',
          mimeType: 'application/pdf',
          sizeBytes: fakePdf.length,
        });
        await fetch(fakePresign.uploadUrl, {
          method: 'PUT',
          headers: fakePresign.requiredHeaders,
          body: new Uint8Array(fakePdf),
        });
        await expect(
          attachmentsService.confirmUpload(orgAId, fakePresign.attachmentId),
        ).rejects.toThrow(UnprocessableEntityException);
        const fakeRow = await prisma.announcementAttachment.findFirst({
          where: { id: fakePresign.attachmentId, organization_id: orgAId },
        });
        expect(fakeRow?.status).toBe(MediaAssetStatus.deleted);

        // 4. Límites de tamaño
        await expect(
          attachmentsService.createUploadUrl(orgAId, teacherAId, {
            originalFilename: 'grande.png',
            mimeType: 'image/png',
            sizeBytes: 2 * 1024 * 1024 + 1,
          }),
        ).rejects.toThrow(PayloadTooLargeException);
        await expect(
          attachmentsService.createUploadUrl(orgAId, teacherAId, {
            originalFilename: 'enorme.pdf',
            mimeType: 'application/pdf',
            sizeBytes: 10 * 1024 * 1024 + 1,
          }),
        ).rejects.toThrow(PayloadTooLargeException);

        // 5. Adjuntar al aviso, firmar URLs y comprobar anti-IDOR
        const ann = await announcementsService.create(orgAId, teacherAId, {
          title: 'Guía PDF',
          body: 'Adjunto material.',
          targetScope: AnnouncementTargetScope.targeted,
          groupIds: [groupAId],
          attachmentIds: [pdfConfirmed.id, pngConfirmed.id],
        });
        const inlineUrl = await announcementsService.getStudentAttachmentUrl(
          orgAId,
          student1UserId,
          ann.id,
          pdfConfirmed.id,
          'inline',
        );
        expect(inlineUrl.expiresInSeconds).toBe(300);
        expect(inlineUrl.url).toContain('inline');

        const downloadUrl = await announcementsService.getStudentAttachmentUrl(
          orgAId,
          student1UserId,
          ann.id,
          pdfConfirmed.id,
          'attachment',
        );
        expect(downloadUrl.url).toContain('attachment');

        // Student2 (Grupo B) no tiene acceso -> 404 anti-IDOR
        await expect(
          announcementsService.getStudentAttachmentUrl(
            orgAId,
            student2UserId,
            ann.id,
            pdfConfirmed.id,
            'inline',
          ),
        ).rejects.toThrow(NotFoundException);

        // Student OrgB no tiene acceso -> 404 anti-IDOR
        await TenantContext.run({ organizationId: orgBId }, async () => {
          await expect(
            announcementsService.getStudentAttachmentUrl(
              orgBId,
              studentOrgBUserId,
              ann.id,
              pdfConfirmed.id,
              'inline',
            ),
          ).rejects.toThrow(NotFoundException);
        });

        // 6. Cron nocturno purga adjunto pending_upload > 24h y registra ScheduledJobRun
        const oldAtt = await attachmentsService.createUploadUrl(orgAId, teacherAId, {
          originalFilename: 'huerfano.pdf',
          mimeType: 'application/pdf',
          sizeBytes: 128,
        });
        await prisma.announcementAttachment.update({
          where: { id: oldAtt.attachmentId, organization_id: orgAId },
          data: { created_at: new Date(Date.now() - 25 * 60 * 60 * 1000) },
        });
        const periodKey = `spec16-${randomUUID().slice(0, 6)}`;
        await maintenanceService.runAnnouncementAttachmentsCleanup(periodKey);
        const oldAfter = await prisma.announcementAttachment.findFirst({
          where: { id: oldAtt.attachmentId, organization_id: orgAId },
        });
        expect(oldAfter?.status).toBe(MediaAssetStatus.deleted);
        const jobRun = await prisma.scheduledJobRun.findFirst({
          where: {
            organization_id: orgAId,
            job_key: 'announcement_attachments_cleanup',
            period_key: periodKey,
          },
        });
        expect(jobRun?.status).toBe('done');

        await announcementsService.remove(orgAId, ann.id);
      });
    });

    it('SPEC-16 RF-5, RF-6, RF-7, RF-8: edición conserva lecturas, tope concurrente 3 fijados, visibilidad dinámica y lectura idempotente sin ProgressEvent', async () => {
      await TenantContext.run({ organizationId: orgAId }, async () => {
        const a1 = await announcementsService.create(orgAId, teacherAId, {
          title: 'Fijado 1',
          body: 'Uno',
          targetScope: AnnouncementTargetScope.all,
          isPinned: true,
        });
        const a2 = await announcementsService.create(orgAId, teacherAId, {
          title: 'Fijado 2',
          body: 'Dos',
          targetScope: AnnouncementTargetScope.targeted,
          groupIds: [groupAId],
          isPinned: true,
        });
        const a3 = await announcementsService.create(orgAId, teacherAId, {
          title: 'Fijado 3',
          body: 'Tres',
          targetScope: AnnouncementTargetScope.targeted,
          studentIds: [student1Id],
          isPinned: true,
        });
        const a4 = await announcementsService.create(orgAId, teacherAId, {
          title: 'Normal 4',
          body: 'Cuatro',
          targetScope: AnnouncementTargetScope.all,
          isPinned: false,
        });

        // 4to fijado -> 409 ANNOUNCEMENT_PIN_LIMIT_REACHED
        await expect(
          announcementsService.togglePin(orgAId, a4.id, true),
        ).rejects.toThrow(ConflictException);

        // Concurrencia al liberar 1 cupo y fijar dos candidatos
        await announcementsService.togglePin(orgAId, a3.id, false);
        const raceResults = await Promise.allSettled([
          announcementsService.togglePin(orgAId, a3.id, true),
          announcementsService.togglePin(orgAId, a4.id, true),
        ]);
        expect(raceResults.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        expect(raceResults.filter((r) => r.status === 'rejected')).toHaveLength(1);

        // Student1 lee a1 y a2 (idempotente, sin Attempt ni ProgressEvent)
        const read1 = await announcementsService.markAsRead(orgAId, student1UserId, a1.id);
        const read1Again = await announcementsService.markAsRead(orgAId, student1UserId, a1.id);
        expect(read1.readAt).toBe(read1Again.readAt);
        await announcementsService.markAsRead(orgAId, student1UserId, a2.id);

        const attemptsCount = await prisma.attempt.count({
          where: { organization_id: orgAId, student_id: student1Id },
        });
        const eventsCount = await prisma.progressEvent.count({
          where: { organization_id: orgAId, student_id: student1Id },
        });
        expect(attemptsCount).toBe(0);
        expect(eventsCount).toBe(0);

        // Editar a1 fija edited_at y conserva AnnouncementRead
        const edited = await announcementsService.update(orgAId, a1.id, {
          body: 'Uno editado',
        });
        expect(edited.editedAt).not.toBeNull();
        expect(edited.readCount).toBe(1);
        expect(edited.totalRecipientsCount).toBe(2);

        const readsDetail = await announcementsService.getReadsDetail(orgAId, a1.id);
        expect(readsDetail.readBy.map((r) => r.studentId)).toEqual([student1Id]);
        expect(readsDetail.unreadBy.map((r) => r.studentId)).toEqual([student2Id]);

        // Traslado dinámico de student1 de Grupo A a Grupo B: deja de ver a2, conserva a3 (individual) y a1 (all)
        await prisma.groupMembership.updateMany({
          where: { organization_id: orgAId, student_id: student1Id, left_at: null },
          data: { left_at: new Date() },
        });
        await prisma.groupMembership.create({
          data: { organization_id: orgAId, group_id: groupBId, student_id: student1Id },
        });
        const visibleAfterMove = await announcementsService.listForStudent(orgAId, student1UserId);
        const visibleIds = visibleAfterMove.items.map((i) => i.id);
        expect(visibleIds).toContain(a1.id);
        expect(visibleIds).toContain(a3.id);
        expect(visibleIds).not.toContain(a2.id);

        // Restaurar membresía a Grupo A
        await prisma.groupMembership.updateMany({
          where: { organization_id: orgAId, student_id: student1Id, left_at: null },
          data: { left_at: new Date() },
        });
        await prisma.groupMembership.create({
          data: { organization_id: orgAId, group_id: groupAId, student_id: student1Id },
        });

        await announcementsService.remove(orgAId, a1.id);
        await announcementsService.remove(orgAId, a2.id);
        await announcementsService.remove(orgAId, a3.id);
        await announcementsService.remove(orgAId, a4.id);
      });
    });

    it('SPEC-16 RF-11: toggle flag announcements (403 ANNOUNCEMENTS_DISABLED) y cascada DELETE student', async () => {
      await TenantContext.run({ organizationId: orgAId }, async () => {
        const ann = await announcementsService.create(orgAId, teacherAId, {
          title: 'Control Flag',
          body: 'Visible solo si flag activo',
          targetScope: AnnouncementTargetScope.targeted,
          studentIds: [student1Id],
        });
        await announcementsService.markAsRead(orgAId, student1UserId, ann.id);

        await featureFlagsService.updateAnnouncementsFlag(orgAId, false);
        await expect(
          announcementsService.listForStudent(orgAId, student1UserId),
        ).rejects.toThrow(ForbiddenException);
        const teacherList = await announcementsService.listForTeacher(orgAId);
        expect(teacherList.items.some((i) => i.id === ann.id)).toBe(true);

        await featureFlagsService.updateAnnouncementsFlag(orgAId, true);

        // Crear alumno temporal y eliminarlo en cascada
        const tmpHash = await argon2.hash('TmpPass2026!', { type: argon2.argon2id });
        const tmpUser = await prisma.user.create({
          data: {
            organization_id: orgAId,
            name: 'Temp Delete',
            email: `tmp-${randomUUID().slice(0, 8)}@spec16.local`,
            password_hash: tmpHash,
            role: Role.student,
          },
        });
        const tmpStudent = await prisma.student.create({
          data: {
            organization_id: orgAId,
            user_id: tmpUser.id,
            birth_date: new Date('2017-01-01'),
            age_segment: AgeSegment.kids,
            level: Level.A1,
            approval_status: ApprovalStatus.approved,
          },
        });
        await prisma.announcementStudent.create({
          data: {
            organization_id: orgAId,
            announcement_id: ann.id,
            student_id: tmpStudent.id,
          },
        });
        await prisma.announcementRead.create({
          data: {
            organization_id: orgAId,
            announcement_id: ann.id,
            student_id: tmpStudent.id,
          },
        });

        await executeStudentDeleteCascade({
          prisma,
          logger: new Logger('Spec16Test'),
          organizationId: orgAId,
          studentId: tmpStudent.id,
        });

        const orphanTarget = await prisma.announcementStudent.count({
          where: { organization_id: orgAId, student_id: tmpStudent.id },
        });
        const orphanRead = await prisma.announcementRead.count({
          where: { organization_id: orgAId, student_id: tmpStudent.id },
        });
        expect(orphanTarget).toBe(0);
        expect(orphanRead).toBe(0);

        // El aviso docente sigue existiendo
        const stillThere = await announcementsService.getForTeacher(orgAId, ann.id);
        expect(stillThere.id).toBe(ann.id);

        await announcementsService.remove(orgAId, ann.id);
      });
    });

    it('SPEC-16 RF-2: teacherB no puede leer ni eliminar avisos de orgA', async () => {
      let annId = '';
      await TenantContext.run({ organizationId: orgAId }, async () => {
        const created = await announcementsService.create(orgAId, teacherAId, {
          title: 'Privado OrgA',
          body: 'Solo orgA',
          targetScope: AnnouncementTargetScope.all,
        });
        annId = created.id;
      });

      await TenantContext.run({ organizationId: orgBId }, async () => {
        expect(teacherBId).toBeTruthy();
        await expect(announcementsService.getForTeacher(orgBId, annId)).rejects.toThrow(
          NotFoundException,
        );
        await expect(announcementsService.remove(orgBId, annId)).rejects.toThrow(
          NotFoundException,
        );
      });

      await TenantContext.run({ organizationId: orgAId }, async () => {
        await announcementsService.remove(orgAId, annId);
      });
    });
  },
);
