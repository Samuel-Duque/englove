import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import * as argon2 from 'argon2';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  Level,
  Role,
  WeeklySummaryDeliveryStatus,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { MailService } from '../src/mail/mail.service';
import { MediaService } from '../src/media/media.service';
import { PendingSummaryService } from '../src/dashboard/pending-summary.service';
import { MaintenanceService } from '../src/maintenance/maintenance.service';
import { WeeklySummaryService } from '../src/weekly-summaries/weekly-summary.service';
import { PublicWeeklySummariesController } from '../src/weekly-summaries/public-weekly-summaries.controller';
import { WeeklySummaryUnsubscribeDto } from '../src/weekly-summaries/dto/weekly-summary-unsubscribe.dto';
import { StudentsService } from '../src/students/students.service';
import { TenantContext } from '../src/common/tenant/tenant.context';
import { AllExceptionsFilter } from '../src/common/all-exceptions.filter';
import { OriginGuard } from '../src/common/guards/origin.guard';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { RolesGuard } from '../src/common/guards/roles.guard';
import {
  PreAuthRateLimiterGuard,
  RateLimiterGuard,
} from '../src/common/rate-limiting/rate-limiter.guard';
import { RateLimiterService } from '../src/common/rate-limiting/rate-limiter.service';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

const MAILPIT_API_URL = (process.env.MAILPIT_API_URL || 'http://127.0.0.1:8025').replace(/\/+$/, '');
const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

interface MailpitSummaryMessage {
  ID: string;
  Subject: string;
  To: Array<{ Address: string }>;
}

interface MailpitDetailMessage {
  ID: string;
  Subject: string;
  Text: string;
  HTML: string;
  To: Array<{ Address: string }>;
}

async function clearMailpit(): Promise<void> {
  await fetch(`${MAILPIT_API_URL}/api/v1/messages`, { method: 'DELETE' });
}

async function listMailpitMessages(): Promise<MailpitSummaryMessage[]> {
  const res = await fetch(`${MAILPIT_API_URL}/api/v1/messages`);
  expect(res.ok).toBe(true);
  const body = (await res.json()) as { messages?: MailpitSummaryMessage[] };
  return body.messages ?? [];
}

async function getMailpitMessage(id: string): Promise<MailpitDetailMessage> {
  const res = await fetch(`${MAILPIT_API_URL}/api/v1/message/${id}`);
  expect(res.ok).toBe(true);
  return (await res.json()) as MailpitDetailMessage;
}

async function getMailpitHeaders(id: string): Promise<Record<string, string[]>> {
  const res = await fetch(`${MAILPIT_API_URL}/api/v1/message/${id}/headers`);
  expect(res.ok).toBe(true);
  return (await res.json()) as Record<string, string[]>;
}

describeIfPostgres('SPEC-25 (PostgreSQL 18 + Mailpit reales): resúmenes semanales a acudientes', () => {
  const prisma = new PrismaService();
  const jwtSecret = 'spec25-postgres-test-secret-value-at-least-32-chars';
  const allowedOrigin = 'http://localhost:3000';

  const config = new ConfigService({
    APP_ENV: 'local',
    PORT: 3001,
    WEB_BASE_URL: allowedOrigin,
    API_PUBLIC_URL: 'http://localhost:3001',
    MAIL_FROM: 'Upward English <notificaciones@upwardenglish.app>',
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: 1025,
    JWT_SECRET: jwtSecret,
    COOKIE_PREFIX: 'upward_english_local_',
  });

  const featureFlagsService = new FeatureFlagsService(prisma);
  const gamificationService = new GamificationService(prisma);
  const mailService = new MailService(config);
  const weeklySummaryService = new WeeklySummaryService(
    prisma,
    featureFlagsService,
    gamificationService,
    mailService,
    config,
  );
  const studentsService = new StudentsService(prisma, mailService, config);
  const maintenanceService = new MaintenanceService(
    prisma,
    gamificationService,
    {} as MediaService,
    featureFlagsService,
    {} as PendingSummaryService,
    mailService,
    undefined,
    undefined,
    weeklySummaryService,
  );

  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const teacherId = randomUUID();
  const groupId = randomUUID();
  const activityDoneId = randomUUID();
  const activityUpcomingId = randomUUID();
  const activityCancelledId = randomUUID();
  const activityGameId = randomUUID();
  const assignDoneId = randomUUID();
  const assignUpcomingId = randomUUID();
  const assignCancelledId = randomUUID();

  // Fixed student UUIDs sorted deterministically (s1 < s2 < s3 < sEmpty < sPending < sDel)
  const s1Id = 'a0000000-0000-4000-8000-000000000001';
  const s2Id = 'a0000000-0000-4000-8000-000000000002';
  const s3Id = 'a0000000-0000-4000-8000-000000000003';
  const sEmptyId = 'a0000000-0000-4000-8000-000000000004';
  const sPendingId = 'a0000000-0000-4000-8000-000000000005';
  const sDelId = 'a0000000-0000-4000-8000-000000000006';

  const u1Id = randomUUID();
  const u2Id = randomUUID();
  const u3Id = randomUUID();
  const uEmptyId = randomUUID();
  const uPendingId = randomUUID();
  const uDelId = randomUUID();

  const mail1 = `acudiente-1-${orgId.slice(0, 8)}@example.test`;
  const mail2 = `acudiente-2-${orgId.slice(0, 8)}@example.test`;
  const mail3 = `acudiente-3-${orgId.slice(0, 8)}@example.test`;
  const mailEmpty = `acudiente-empty-${orgId.slice(0, 8)}@example.test`;

  const fridayBogota = new Date('2026-12-18T22:00:00.000Z'); // Fri 17:00 America/Bogota
  const saturdayBogota = new Date('2026-12-19T15:00:00.000Z'); // Sat 10:00 America/Bogota

  beforeAll(async () => {
    await prisma.onModuleInit();

    // Ensure Mailpit is actually reachable before running assertions
    const health = await fetch(`${MAILPIT_API_URL}/api/v1/messages`, {
      signal: AbortSignal.timeout(2000),
    });
    expect(health.ok, 'Mailpit debe estar activo en 127.0.0.1:8025').toBe(true);
    await clearMailpit();

    const passwordHash = await argon2.hash('Spec25Pass2026!', { type: argon2.argon2id });

    await prisma.organization.createMany({
      data: [
        { id: orgId, name: 'SPEC-25 Org', slug: `spec25-${orgId.slice(0, 8)}` },
        { id: otherOrgId, name: 'SPEC-25 Other Org', slug: `spec25-other-${otherOrgId.slice(0, 8)}` },
      ],
    });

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
          {
            organization_id: orgId,
            key: 'guardian_summaries',
            enabled: false,
            config: { daily_cap: 2 },
          },
        ],
      });

      await prisma.user.create({
        data: {
          id: teacherId,
          organization_id: orgId,
          name: 'Profe Spec25',
          email: `teacher-${orgId.slice(0, 8)}@example.test`,
          password_hash: passwordHash,
          role: Role.teacher,
        },
      });

      await prisma.group.create({
        data: { id: groupId, organization_id: orgId, name: 'Grupo Spec25' },
      });

      const studentUsers = [
        { userId: u1Id, studentId: s1Id, name: 'Sofía <b>Uno</b>', mail: `u1-${orgId.slice(0, 8)}@example.test`, gEmail: mail1, enabled: true, status: ApprovalStatus.approved },
        { userId: u2Id, studentId: s2Id, name: 'Mateo Dos', mail: `u2-${orgId.slice(0, 8)}@example.test`, gEmail: mail2, enabled: true, status: ApprovalStatus.approved },
        { userId: u3Id, studentId: s3Id, name: 'Camila Tres', mail: `u3-${orgId.slice(0, 8)}@example.test`, gEmail: mail3, enabled: true, status: ApprovalStatus.approved },
        { userId: uEmptyId, studentId: sEmptyId, name: 'Lucas Vacío', mail: `uempty-${orgId.slice(0, 8)}@example.test`, gEmail: mailEmpty, enabled: true, status: ApprovalStatus.approved },
        { userId: uPendingId, studentId: sPendingId, name: 'Elena Pendiente', mail: `upend-${orgId.slice(0, 8)}@example.test`, gEmail: null, enabled: false, status: ApprovalStatus.pending_approval },
        { userId: uDelId, studentId: sDelId, name: 'Diego Borrar', mail: `udel-${orgId.slice(0, 8)}@example.test`, gEmail: `del-${orgId.slice(0, 8)}@example.test`, enabled: true, status: ApprovalStatus.approved },
      ];

      for (const s of studentUsers) {
        await prisma.user.create({
          data: {
            id: s.userId,
            organization_id: orgId,
            name: s.name,
            email: s.mail,
            password_hash: passwordHash,
            role: Role.student,
          },
        });
        await prisma.student.create({
          data: {
            id: s.studentId,
            organization_id: orgId,
            user_id: s.userId,
            birth_date: new Date('2017-05-15'),
            age_segment: AgeSegment.kids,
            level: s.status === ApprovalStatus.approved ? Level.A1 : null,
            approval_status: s.status,
            guardian_email: s.gEmail,
            guardian_summary_enabled: s.enabled,
          },
        });
      }

      // s1, s2, s3 belong to groupId; sEmpty has NO group and NO activity
      await prisma.groupMembership.createMany({
        data: [
          { organization_id: orgId, group_id: groupId, student_id: s1Id },
          { organization_id: orgId, group_id: groupId, student_id: s2Id },
          { organization_id: orgId, group_id: groupId, student_id: s3Id },
        ],
      });

      await prisma.activity.createMany({
        data: [
          {
            id: activityDoneId,
            organization_id: orgId,
            title: 'Reading <b>Animals</b>',
            type: ActivityType.fill_blank,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherId,
          },
          {
            id: activityUpcomingId,
            organization_id: orgId,
            title: 'Listening Next Week',
            type: ActivityType.listening,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherId,
          },
          {
            id: activityCancelledId,
            organization_id: orgId,
            title: 'Cancelled Task',
            type: ActivityType.open_question,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherId,
          },
          {
            id: activityGameId,
            organization_id: orgId,
            title: 'Match Colors Game',
            type: ActivityType.game,
            level: Level.A1,
            status: ActivityStatus.published,
            created_by: teacherId,
          },
        ],
      });

      await prisma.assignment.createMany({
        data: [
          {
            id: assignDoneId,
            organization_id: orgId,
            activity_id: activityDoneId,
            group_id: groupId,
            opens_at: new Date('2026-12-14T10:00:00.000Z'),
            due_at: new Date('2026-12-20T22:00:00.000Z'),
          },
          {
            id: assignUpcomingId,
            organization_id: orgId,
            activity_id: activityUpcomingId,
            group_id: groupId,
            opens_at: new Date('2026-12-16T10:00:00.000Z'),
            due_at: new Date('2026-12-22T22:00:00.000Z'),
          },
          {
            id: assignCancelledId,
            organization_id: orgId,
            activity_id: activityCancelledId,
            group_id: groupId,
            opens_at: new Date('2026-12-14T10:00:00.000Z'),
            due_at: new Date('2026-12-21T22:00:00.000Z'),
            cancelled_at: new Date('2026-12-15T10:00:00.000Z'),
          },
        ],
      });

      // s1 completed assignDone with score 4.7 and private review comment, plus 2 game sessions
      const attDone1Id = randomUUID();
      await prisma.attempt.create({
        data: {
          id: attDone1Id,
          organization_id: orgId,
          assignment_id: assignDoneId,
          student_id: s1Id,
          attempt_number: 1,
          status: AttemptStatus.graded,
          score: 4.7,
          started_at: new Date('2026-12-15T15:00:00.000Z'),
          finished_at: new Date('2026-12-15T15:15:00.000Z'),
          graded_at: new Date('2026-12-15T16:00:00.000Z'),
        },
      });
      await prisma.review.create({
        data: {
          organization_id: orgId,
          attempt_id: attDone1Id,
          reviewer_id: teacherId,
          comment: 'COMENTARIO_DOCENTE_PRIVADO_SECRETO',
          stickers: ['star'],
        },
      });
      // Cancelled assignment attempt should be ignored
      await prisma.attempt.create({
        data: {
          organization_id: orgId,
          assignment_id: assignCancelledId,
          student_id: s1Id,
          attempt_number: 1,
          status: AttemptStatus.pending_review,
          started_at: new Date('2026-12-15T12:00:00.000Z'),
          finished_at: new Date('2026-12-15T12:10:00.000Z'),
        },
      });
      // 2 autonomous game attempts in same ISO week
      await prisma.attempt.createMany({
        data: [
          {
            organization_id: orgId,
            activity_id: activityGameId,
            student_id: s1Id,
            attempt_number: 1,
            status: AttemptStatus.graded,
            score: 4.0,
            started_at: new Date('2026-12-16T14:00:00.000Z'),
            finished_at: new Date('2026-12-16T14:05:00.000Z'),
            graded_at: new Date('2026-12-16T14:05:00.000Z'),
          },
          {
            organization_id: orgId,
            activity_id: activityGameId,
            student_id: s1Id,
            attempt_number: 2,
            status: AttemptStatus.graded,
            score: 5.0,
            started_at: new Date('2026-12-17T14:00:00.000Z'),
            finished_at: new Date('2026-12-17T14:05:00.000Z'),
            graded_at: new Date('2026-12-17T14:05:00.000Z'),
          },
        ],
      });
    });
  });

  afterAll(async () => {
    try {
      await TenantContext.run({ organizationId: orgId }, async () => {
        await prisma.weeklySummaryDelivery.deleteMany({ where: { organization_id: orgId } });
        await prisma.scheduledJobRun.deleteMany({ where: { organization_id: orgId } });
        await prisma.review.deleteMany({ where: { organization_id: orgId } });
        await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
        await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
        await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
        await prisma.activity.deleteMany({ where: { organization_id: orgId } });
        await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
        await prisma.group.deleteMany({ where: { organization_id: orgId } });
        await prisma.student.deleteMany({ where: { organization_id: orgId } });
        await prisma.user.deleteMany({ where: { organization_id: orgId } });
        await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
      });
      await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    } finally {
      await prisma.onModuleDestroy();
    }
  });

  it('RF-2: agrega entregadas, juegos y pendientes próximos excluyendo game/canceladas y sin notas', async () => {
    const summary = await TenantContext.run({ organizationId: orgId }, () =>
      weeklySummaryService.buildStudentWeeklySummary(orgId, s1Id, fridayBogota),
    );
    expect(summary).not.toBeNull();
    expect(summary?.completedCount).toBe(1);
    expect(summary?.completedTitles).toEqual(['Reading <b>Animals</b>']);
    expect(summary?.gamesPlayedCount).toBe(2);
    expect(summary?.upcomingPendingCount).toBe(1);
    expect(summary?.upcomingPendingItems[0]?.title).toBe('Listening Next Week');
  });

  it('RF-3 y RF-4: flag apagado envía 0; al activar respeta dailyCap=2, escalona viernes->sábado, verifica Mailpit sin PII/notas y 0 duplicados', async () => {
    await clearMailpit();
    const loggerSpy = vi.spyOn(Logger.prototype, 'log');

    // Flag apagado por defecto -> 0 envíos y 0 filas ScheduledJobRun
    await maintenanceService.runGuardianWeeklySummary(fridayBogota, orgId);
    expect(await listMailpitMessages()).toHaveLength(0);

    // Activar flag con daily_cap = 2
    await TenantContext.run({ organizationId: orgId }, () =>
      featureFlagsService.updateGuardianSummariesFlag(orgId, true, 2),
    );

    // Corrida viernes 17:00 Bogota: s1 (sent), s2 (sent), sEmpty (skipped sin consumir cuota); s3 queda pendiente para sábado
    await maintenanceService.runGuardianWeeklySummary(fridayBogota, orgId);

    const fridayMessages = await listMailpitMessages();
    expect(fridayMessages).toHaveLength(2);
    const recipientsFriday = fridayMessages.map((m) => m.To[0]?.Address).sort();
    expect(recipientsFriday).toEqual([mail1, mail2].sort());

    // Verificar en Mailpit el correo de s1: asunto neutro, escape HTML, enlace /baja-resumen, cabeceras RFC 8058 y cero notas/comentarios
    const s1MsgSummary = fridayMessages.find((m) => m.To[0]?.Address === mail1);
    expect(s1MsgSummary).toBeDefined();
    expect(s1MsgSummary?.Subject).toBe('Resumen semanal de progreso en Upward English');

    const s1MsgDetail = await getMailpitMessage(s1MsgSummary!.ID);
    const s1Headers = await getMailpitHeaders(s1MsgSummary!.ID);

    expect(s1MsgDetail.HTML).toContain('/baja-resumen?token=');
    expect(s1MsgDetail.Text).toContain('/baja-resumen?token=');
    expect(s1MsgDetail.HTML).toContain('Reading &lt;b&gt;Animals&lt;/b&gt;');
    expect(s1MsgDetail.HTML).not.toContain('<b>Animals</b>');
    for (const forbidden of ['4.7', '4,7', 'COMENTARIO_DOCENTE_PRIVADO_SECRETO']) {
      expect(s1MsgDetail.HTML).not.toContain(forbidden);
      expect(s1MsgDetail.Text).not.toContain(forbidden);
    }

    const listUnsub = s1Headers['List-Unsubscribe']?.[0] ?? '';
    const listUnsubPost = s1Headers['List-Unsubscribe-Post']?.[0] ?? '';
    expect(listUnsub).toContain('/api/v1/public/weekly-summaries/unsubscribe?token=');
    expect(listUnsubPost).toBe('List-Unsubscribe=One-Click');

    // Verificar que logs no contienen PII
    for (const call of loggerSpy.mock.calls) {
      const joined = call.map(String).join(' ');
      expect(joined).not.toContain(mail1);
      expect(joined).not.toContain(mail2);
      expect(joined).not.toContain('Sofía');
    }
    loggerSpy.mockRestore();

    // Re-ejecución del mismo viernes -> 0 duplicados
    await maintenanceService.runGuardianWeeklySummary(fridayBogota, orgId);
    expect(await listMailpitMessages()).toHaveLength(2);

    // Corrida sábado 10:00 Bogota -> envía s3 (remanente escalonado)
    await maintenanceService.runGuardianWeeklySummary(saturdayBogota, orgId);
    const afterSaturdayMessages = await listMailpitMessages();
    expect(afterSaturdayMessages).toHaveLength(3);
    expect(afterSaturdayMessages.some((m) => m.To[0]?.Address === mail3)).toBe(true);

    // Verificar estados en BD
    const deliveries = await TenantContext.run({ organizationId: orgId }, () =>
      prisma.weeklySummaryDelivery.findMany({ where: { organization_id: orgId } }),
    );
    const byStudent = new Map(deliveries.map((d) => [d.student_id, d.status]));
    expect(byStudent.get(s1Id)).toBe(WeeklySummaryDeliveryStatus.sent);
    expect(byStudent.get(s2Id)).toBe(WeeklySummaryDeliveryStatus.sent);
    expect(byStudent.get(s3Id)).toBe(WeeklySummaryDeliveryStatus.sent);
    expect(byStudent.get(sEmptyId)).toBe(WeeklySummaryDeliveryStatus.skipped);
  });

  it('RF-5: POST /public/weekly-summaries/unsubscribe (JSON, RFC 8058, sin enumeración, anti-prefetch, rate limit 20/min)', async () => {
    const rateLimiter = new RateLimiterService();
    const jwtService = new JwtService({ secret: jwtSecret });
    const reflector = new Reflector();
    const guards = [
      new PreAuthRateLimiterGuard(rateLimiter, config),
      new OriginGuard(config, rateLimiter),
      new JwtAuthGuard(reflector, jwtService, config, prisma, rateLimiter),
      new RolesGuard(reflector),
      new RateLimiterGuard(rateLimiter),
    ];
    const filter = new AllExceptionsFilter();
    const controller = new PublicWeeklySummariesController(weeklySummaryService);
    const app = express();
    app.use(cookieParser());
    app.use(express.json());
    app.use(express.urlencoded({ extended: true }));

    app.post('/api/v1/public/weekly-summaries/unsubscribe', async (req: Request, res: Response, next: NextFunction) => {
      const handlerFn = () => undefined;
      Reflect.defineMetadata(IS_PUBLIC_KEY, true, handlerFn);
      class Dummy {}
      const ctx = new ExecutionContextHost([req, res, next], Dummy, handlerFn);
      ctx.setType('http');
      try {
        for (const guard of guards) {
          await guard.canActivate(ctx);
        }
        const dto = plainToInstance(WeeklySummaryUnsubscribeDto, req.body ?? {});
        const errs = await validate(dto);
        if (errs.length > 0) {
          res.status(400).json({ code: 'VALIDATION_ERROR' });
          return;
        }
        const queryToken = typeof req.query.token === 'string' ? req.query.token : undefined;
        const result = await controller.unsubscribe(dto, queryToken);
        res.status(200).json(result);
      } catch (err) {
        filter.catch(err, ctx);
      }
    });

    const server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Puerto inválido');
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // Valid token for s1
      const { token: tokenS1 } = weeklySummaryService.createUnsubscribeUrl({
        organizationId: orgId,
        studentId: s1Id,
        guardianEmail: mail1,
      });

      // GET does not exist / does not mutate
      const getRes = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe?token=${encodeURIComponent(tokenS1)}`);
      expect(getRes.status).toBe(404);

      // Disallowed Origin -> 403
      const badOriginRes = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example.com' },
        body: JSON.stringify({ token: tokenS1 }),
      });
      expect(badOriginRes.status).toBe(403);

      // JSON POST with allowed Origin -> 200
      const okJsonRes = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: allowedOrigin },
        body: JSON.stringify({ token: tokenS1 }),
      });
      expect(okJsonRes.status).toBe(200);
      const okBody = (await okJsonRes.json()) as { unsubscribed: boolean; message: string };
      expect(okBody.unsubscribed).toBe(true);

      const updatedS1 = await TenantContext.run({ organizationId: orgId }, () =>
        prisma.student.findFirst({ where: { id: s1Id, organization_id: orgId } }),
      );
      expect(updatedS1?.guardian_summary_enabled).toBe(false);
      expect(updatedS1?.guardian_summary_unsubscribed_at).not.toBeNull();

      // RFC 8058 form POST without Origin -> 200 for s2
      const { token: tokenS2 } = weeklySummaryService.createUnsubscribeUrl({
        organizationId: orgId,
        studentId: s2Id,
        guardianEmail: mail2,
      });
      const rfcRes = await fetch(
        `${baseUrl}/api/v1/public/weekly-summaries/unsubscribe?token=${encodeURIComponent(tokenS2)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'List-Unsubscribe=One-Click',
        },
      );
      expect(rfcRes.status).toBe(200);

      const updatedS2 = await TenantContext.run({ organizationId: orgId }, () =>
        prisma.student.findFirst({ where: { id: s2Id, organization_id: orgId } }),
      );
      expect(updatedS2?.guardian_summary_enabled).toBe(false);
      expect(updatedS2?.guardian_summary_unsubscribed_at).not.toBeNull();

      // Invalid/expired tokens -> 400 UNSUBSCRIBE_TOKEN_INVALID
      const expiredRes = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: allowedOrigin },
        body: JSON.stringify({
          token: weeklySummaryService.createUnsubscribeUrl({
            organizationId: orgId,
            studentId: s3Id,
            guardianEmail: mail3,
            now: new Date(Date.now() - 95 * 24 * 60 * 60 * 1000),
          }).token,
        }),
      });
      expect(expiredRes.status).toBe(400);
      expect(((await expiredRes.json()) as { code: string }).code).toBe('UNSUBSCRIBE_TOKEN_INVALID');

      // Deleted / nonexistent student with valid signature -> 200 uniform (no enumeration)
      const ghostToken = weeklySummaryService.createUnsubscribeUrl({
        organizationId: orgId,
        studentId: randomUUID(),
        guardianEmail: 'ghost@example.test',
      }).token;
      const ghostRes = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: allowedOrigin },
        body: JSON.stringify({ token: ghostToken }),
      });
      expect(ghostRes.status).toBe(200);
      const ghostBody = (await ghostRes.json()) as { unsubscribed: boolean; message: string };
      expect(ghostBody).toEqual(okBody);

      // Exhaust 20 req/min rate limit bucket (already used 4 valid/checked requests)
      let hit429 = false;
      for (let i = 0; i < 20; i++) {
        const res = await fetch(`${baseUrl}/api/v1/public/weekly-summaries/unsubscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: allowedOrigin },
          body: JSON.stringify({ token: ghostToken }),
        });
        if (res.status === 429) {
          hit429 = true;
          break;
        }
      }
      expect(hit429).toBe(true);
    } finally {
      await new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve())));
      rateLimiter.onModuleDestroy();
    }
  });

  it('RF-6: validaciones de PATCH /students/:id, reactivación, cross-tenant 404 y cascada DELETE /students/:id', async () => {
    // s1 was unsubscribed in RF-5 -> reactivating same email without confirmResubscribe fails 409
    await expect(
      TenantContext.run({ organizationId: orgId }, () =>
        studentsService.updateStudent(orgId, s1Id, { guardianSummaryEnabled: true }),
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'GUARDIAN_SUMMARY_UNSUBSCRIBED' },
    });

    // Reactivating WITH confirmResubscribe clears unsubscribed timestamp
    const reactivated = await TenantContext.run({ organizationId: orgId }, () =>
      studentsService.updateStudent(orgId, s1Id, {
        guardianSummaryEnabled: true,
        confirmResubscribe: true,
      }),
    );
    expect(reactivated.guardianSummaryEnabled).toBe(true);
    expect(reactivated.guardianSummaryUnsubscribedAt).toBeNull();

    // Pending student cannot enable summary -> 409 STUDENT_NOT_APPROVED
    await expect(
      TenantContext.run({ organizationId: orgId }, () =>
        studentsService.updateStudent(orgId, sPendingId, {
          guardianEmail: 'pendiente-acudiente@example.test',
          guardianSummaryEnabled: true,
        }),
      ),
    ).rejects.toMatchObject({
      status: 409,
      response: { code: 'STUDENT_NOT_APPROVED' },
    });

    // Enabling without email -> 422 GUARDIAN_EMAIL_REQUIRED
    await expect(
      TenantContext.run({ organizationId: orgId }, () =>
        studentsService.updateStudent(orgId, s1Id, {
          guardianEmail: null,
          guardianSummaryEnabled: true,
        }),
      ),
    ).rejects.toMatchObject({
      status: 422,
      response: { code: 'GUARDIAN_EMAIL_REQUIRED' },
    });

    // Clearing email automatically disables opt-in
    const cleared = await TenantContext.run({ organizationId: orgId }, () =>
      studentsService.updateStudent(orgId, s1Id, { guardianEmail: null }),
    );
    expect(cleared.guardianEmail).toBeNull();
    expect(cleared.guardianSummaryEnabled).toBe(false);

    // Cross-tenant -> 404 STUDENT_NOT_FOUND
    await expect(
      TenantContext.run({ organizationId: otherOrgId }, () =>
        studentsService.updateStudent(otherOrgId, s1Id, { guardianName: 'Hack' }),
      ),
    ).rejects.toMatchObject({
      status: 404,
      response: { code: 'STUDENT_NOT_FOUND' },
    });

    // Cascade delete purges weekly_summary_deliveries
    await TenantContext.run({ organizationId: orgId }, async () => {
      await prisma.weeklySummaryDelivery.create({
        data: {
          organization_id: orgId,
          student_id: sDelId,
          iso_week: '2026-W50',
          status: WeeklySummaryDeliveryStatus.sent,
          sent_at: new Date(),
        },
      });
      await studentsService.deleteStudentCascade(orgId, sDelId);
      const remaining = await prisma.weeklySummaryDelivery.count({
        where: { organization_id: orgId, student_id: sDelId },
      });
      expect(remaining).toBe(0);
    });
  });
});
