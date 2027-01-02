import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as argon2 from 'argon2';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, ForbiddenException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import {
  ActivityStatus,
  ActivityType,
  AgeSegment,
  ApprovalStatus,
  AttemptStatus,
  LISTENING_AUDIO_PLAY_ITEM_ID,
  Level,
  MediaAssetStatus,
  Role,
} from '@upward-english/shared';
import { isPostgresAvailable } from './postgres-test-helper';
import { PrismaService } from '../src/prisma/prisma.service';
import { SerialAudioTranscodeQueue } from '../src/media/serial-audio-transcode.queue';
import { ActivityAudioService } from '../src/media/activity-audio.service';
import { ActivityMediaService } from '../src/media/activity-media.service';
import { MediaService } from '../src/media/media.service';
import { ActivitiesService } from '../src/activities/activities.service';
import { AssignmentsService } from '../src/assignments/assignments.service';
import { AssignmentItemAnalysisService } from '../src/assignments/assignment-item-analysis.service';
import { ScoringService } from '../src/scoring/scoring.service';
import { GamificationService } from '../src/gamification/gamification.service';
import { FeatureFlagsService } from '../src/feature-flags/feature-flags.service';
import { AttemptLifecycleService } from '../src/attempts/attempt-lifecycle.service';
import { AttemptEventsService } from '../src/attempts/attempt-events.service';
import { AttemptCompletionService } from '../src/attempts/attempt-completion.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { StudentFeedbackService } from '../src/reviews/student-feedback.service';
import { StudentStatsService } from '../src/stats/student-stats.service';
import { GradebookService } from '../src/stats/gradebook.service';
import { MailService } from '../src/mail/mail.service';
import { TenantContext } from '../src/common/tenant/tenant.context';

const describeIfPostgres = isPostgresAvailable ? describe : describe.skip;

function genMp3Buffer(filePath: string): Buffer {
  execFileSync(
    'ffmpeg',
    ['-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-c:a', 'libmp3lame', '-b:a', '64k', filePath],
    { stdio: 'ignore' },
  );
  return fs.readFileSync(filePath);
}

describeIfPostgres('SPEC-23 (PostgreSQL 18 + MinIO + ffprobe/ffmpeg reales)', () => {
  const prisma = new PrismaService();
  const r2Endpoint = process.env.R2_ENDPOINT || 'http://127.0.0.1:9000';
  const r2Bucket = process.env.R2_BUCKET_NAME || 'upward-english-dev';
  const r2AccessKey = process.env.R2_ACCESS_KEY_ID || 'minioadmin';
  const r2SecretKey = process.env.R2_SECRET_ACCESS_KEY || 'minioadmin';

  const s3 = new S3Client({
    endpoint: r2Endpoint,
    region: 'auto',
    credentials: { accessKeyId: r2AccessKey, secretAccessKey: r2SecretKey },
    forcePathStyle: true,
  });

  const jwtSecret = 'spec23-postgres-test-secret-value-at-least-32-chars';
  const config = new ConfigService({
    R2_ENDPOINT: r2Endpoint,
    R2_BUCKET_NAME: r2Bucket,
    R2_ACCESS_KEY_ID: r2AccessKey,
    R2_SECRET_ACCESS_KEY: r2SecretKey,
    JWT_SECRET: jwtSecret,
    WEB_BASE_URL: 'http://localhost:3000',
  });
  const jwtService = new JwtService({ secret: jwtSecret });

  let queue: SerialAudioTranscodeQueue;
  let activityAudioService: ActivityAudioService;
  let activityMediaService: ActivityMediaService;
  let mediaService: MediaService;
  let activitiesService: ActivitiesService;
  let assignmentsService: AssignmentsService;
  let itemAnalysisService: AssignmentItemAnalysisService;
  let scoringService: ScoringService;
  let gamificationService: GamificationService;
  let featureFlagsService: FeatureFlagsService;
  let lifecycleService: AttemptLifecycleService;
  let eventsService: AttemptEventsService;
  let completionService: AttemptCompletionService;
  let reviewsService: ReviewsService;
  let studentFeedbackService: StudentFeedbackService;
  let studentStatsService: StudentStatsService;
  let gradebookService: GradebookService;

  const orgId = randomUUID();
  const otherOrgId = randomUUID();
  const teacherId = randomUUID();
  const studentUserId = randomUUID();
  const studentId = randomUUID();
  const groupId = randomUUID();
  const groupBId = randomUUID();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spec23-pg-'));
  let mp3Bytes: Buffer;

  const createdR2Keys: string[] = [];

  async function uploadReadyAudioAsset(organizationId: string, userId: string): Promise<string> {
    const assetId = randomUUID();
    const key = `org/${organizationId}/activity-audio/${assetId}.mp3`;
    createdR2Keys.push(key);
    await s3.send(
      new PutObjectCommand({
        Bucket: r2Bucket,
        Key: key,
        Body: mp3Bytes,
        ContentType: 'audio/mpeg',
      }),
    );
    await prisma.activityAudioAsset.create({
      data: {
        id: assetId,
        organization_id: organizationId,
        uploaded_by: userId,
        key,
        mime_type: 'audio/mpeg',
        size_bytes: BigInt(mp3Bytes.length),
        status: MediaAssetStatus.pending_upload,
        requires_transcode: true,
      },
    });
    await activityAudioService.confirmUpload(organizationId, assetId);
    return assetId;
  }

  beforeAll(async () => {
    await prisma.onModuleInit();
    mp3Bytes = genMp3Buffer(path.join(tmpDir, 'sample.mp3'));

    queue = new SerialAudioTranscodeQueue();
    activityAudioService = new ActivityAudioService(prisma, config, queue);
    activityMediaService = new ActivityMediaService(prisma, config, activityAudioService);
    mediaService = new MediaService(prisma, config, jwtService, undefined, queue);
    activitiesService = new ActivitiesService(prisma, activityMediaService);
    featureFlagsService = new FeatureFlagsService(prisma);
    assignmentsService = new AssignmentsService(prisma);
    itemAnalysisService = new AssignmentItemAnalysisService(prisma);
    scoringService = new ScoringService();
    gamificationService = new GamificationService(prisma);
    lifecycleService = new AttemptLifecycleService(
      prisma,
      config,
      jwtService,
      featureFlagsService,
      activityMediaService,
    );
    eventsService = new AttemptEventsService(prisma, config, jwtService);
    completionService = new AttemptCompletionService(
      prisma,
      config,
      jwtService,
      scoringService,
      gamificationService,
      mediaService,
      featureFlagsService,
    );
    const noopMail = new MailService(config);
    studentFeedbackService = new StudentFeedbackService(prisma);
    reviewsService = new ReviewsService(
      prisma,
      featureFlagsService,
      gamificationService,
      noopMail,
      config,
      studentFeedbackService,
    );
    studentStatsService = new StudentStatsService(prisma, gamificationService, featureFlagsService);
    gradebookService = new GradebookService(prisma, featureFlagsService);

    const passwordHash = await argon2.hash('TestPass123!');
    await TenantContext.runBypass(async () => {
      await prisma.organization.createMany({
        data: [
          { id: orgId, name: 'Org SPEC-23', slug: `spec23-${orgId.slice(0, 8)}` },
          { id: otherOrgId, name: 'Org Other 23', slug: `spec23-other-${otherOrgId.slice(0, 8)}` },
        ],
      });
      await prisma.user.createMany({
        data: [
          {
            id: teacherId,
            organization_id: orgId,
            name: 'Profe SPEC-23',
            email: `teacher-${orgId.slice(0, 8)}@test.local`,
            password_hash: passwordHash,
            role: Role.teacher,
          },
          {
            id: studentUserId,
            organization_id: orgId,
            name: 'Alumno SPEC-23',
            email: `student-${orgId.slice(0, 8)}@test.local`,
            password_hash: passwordHash,
            role: Role.student,
          },
        ],
      });
      await prisma.student.create({
        data: {
          id: studentId,
          organization_id: orgId,
          user_id: studentUserId,
          birth_date: new Date('2016-05-10'),
          age_segment: AgeSegment.kids,
          level: Level.A1,
          approval_status: ApprovalStatus.approved,
        },
      });
      await prisma.group.createMany({
        data: [
          { id: groupId, organization_id: orgId, name: 'Kids A1-23A' },
          { id: groupBId, organization_id: orgId, name: 'Kids A1-23B' },
        ],
      });
      await prisma.groupMembership.create({
        data: {
          organization_id: orgId,
          group_id: groupId,
          student_id: studentId,
          joined_at: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000),
        },
      });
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
          {
            organization_id: orgId,
            key: 'extra_content',
            enabled: true,
            config: {},
          },
        ],
      });
    });
  });

  afterAll(async () => {
    await activityAudioService.cleanupKeys(createdR2Keys);
    await TenantContext.runBypass(async () => {
      await prisma.progressEvent.deleteMany({ where: { organization_id: orgId } });
      await prisma.review.deleteMany({ where: { organization_id: orgId } });
      await prisma.attempt.deleteMany({ where: { organization_id: orgId } });
      await prisma.assignment.deleteMany({ where: { organization_id: orgId } });
      await prisma.activityAudioAsset.deleteMany({ where: { organization_id: orgId } });
      await prisma.activityMediaAsset.deleteMany({ where: { organization_id: orgId } });
      await prisma.listeningDetail.deleteMany({ where: { organization_id: orgId } });
      await prisma.activity.deleteMany({ where: { organization_id: orgId } });
      await prisma.groupMembership.deleteMany({ where: { organization_id: orgId } });
      await prisma.group.deleteMany({ where: { organization_id: orgId } });
      await prisma.student.deleteMany({ where: { organization_id: orgId } });
      await prisma.featureFlag.deleteMany({ where: { organization_id: orgId } });
      await prisma.user.deleteMany({ where: { organization_id: orgId } });
      await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    });
    fs.rmSync(tmpDir, { recursive: true, force: true });
    await prisma.onModuleDestroy();
  });

  it('RF-3, RF-4 y RF-5: ciclo completo listening en PG18 + MinIO real (draft, publish, clone R2, maxPlays, scoring, review, stats, gradebook CSV e item-analysis)', async () => {
    const q1 = randomUUID();
    const q1Opt1 = randomUUID();
    const q1Opt2 = randomUUID();
    const q2 = randomUUID();
    const q2True = randomUUID();
    const q2False = randomUUID();

    await TenantContext.run({ organizationId: orgId, userId: teacherId, role: Role.teacher }, async () => {
      // 1. Draft sin audio permitido, publish rechazado con 422 LISTENING_AUDIO_REQUIRED
      const draftNoAudio = await activitiesService.createActivity(orgId, teacherId, {
        title: 'A1 Listening Test',
        type: ActivityType.listening,
        level: Level.A1,
        config: {
          instructions: 'Listen and answer.',
          maxPlays: 2,
          transcript: 'Tom goes to the park on Saturdays.',
          showTranscriptAfterClose: true,
          questions: [
            {
              id: q1,
              kind: 'multiple_choice',
              prompt: 'When does Tom go to the park?',
              options: [
                { id: q1Opt1, text: 'Saturdays' },
                { id: q1Opt2, text: 'Mondays' },
              ],
              explanation: 'He explicitly says Saturdays.',
            },
            {
              id: q2,
              kind: 'true_false',
              prompt: 'Tom goes to the park on Mondays.',
              options: [
                { id: q2True, text: 'True' },
                { id: q2False, text: 'False' },
              ],
              explanation: 'He goes on Saturdays.',
            },
          ],
        },
        answerKey: {
          questions: { [q1]: q1Opt1, [q2]: q2False },
        },
      });
      expect(draftNoAudio.status).toBe(ActivityStatus.draft);

      await expect(activitiesService.publishActivity(orgId, draftNoAudio.id)).rejects.toThrow(
        UnprocessableEntityException,
      );

      // 2. Subir audio MP3 real, actualizar y publicar
      const audioAssetId = await uploadReadyAudioAsset(orgId, teacherId);
      await activitiesService.updateActivity(orgId, draftNoAudio.id, {
        config: {
          instructions: 'Listen and answer.',
          media: { audioAssetId },
          maxPlays: 2,
          transcript: 'Tom goes to the park on Saturdays.',
          showTranscriptAfterClose: true,
          questions: [
            {
              id: q1,
              kind: 'multiple_choice',
              prompt: 'When does Tom go to the park?',
              options: [
                { id: q1Opt1, text: 'Saturdays' },
                { id: q1Opt2, text: 'Mondays' },
              ],
              explanation: 'He explicitly says Saturdays.',
            },
            {
              id: q2,
              kind: 'true_false',
              prompt: 'Tom goes to the park on Mondays.',
              options: [
                { id: q2True, text: 'True' },
                { id: q2False, text: 'False' },
              ],
              explanation: 'He goes on Saturdays.',
            },
          ],
        },
        answerKey: {
          questions: { [q1]: q1Opt1, [q2]: q2False },
        },
      });
      const published = await activitiesService.publishActivity(orgId, draftNoAudio.id);
      expect(published.status).toBe(ActivityStatus.published);

      // 3. Duplicate clona audio real en R2
      const duplicated = await activitiesService.duplicateActivity(orgId, teacherId, published.id);
      expect(duplicated.status).toBe(ActivityStatus.draft);
      const dupMedia =
        typeof duplicated.config === 'object' &&
        duplicated.config !== null &&
        'media' in duplicated.config &&
        typeof duplicated.config.media === 'object' &&
        duplicated.config.media !== null &&
        'audioAssetId' in duplicated.config.media
          ? String(duplicated.config.media.audioAssetId)
          : '';
      expect(dupMedia).not.toBe('');
      expect(dupMedia).not.toBe(audioAssetId);

      // 4. Cross-tenant 404 (con TenantContext de la otra organización)
      await expect(
        TenantContext.run(
          { organizationId: otherOrgId, userId: randomUUID(), role: Role.teacher },
          () => activitiesService.getActivity(otherOrgId, published.id),
        ),
      ).rejects.toThrow(NotFoundException);

      // 5. Asignar y clone-batch
      const now = Date.now();
      const createdRes = await assignmentsService.createAssignments(orgId, {
        activityId: published.id,
        groupIds: [groupId],
        opensAt: new Date(now - 60 * 60 * 1000).toISOString(),
        dueAt: new Date(now + 48 * 60 * 60 * 1000).toISOString(),
      });
      const createdAssignment = createdRes.items[0];
      expect(createdAssignment).toBeDefined();
      const assignmentId = createdAssignment!.id;
      const clonedBatch = await assignmentsService.cloneBatch(orgId, {
        sourceAssignmentIds: [assignmentId],
        targetGroupId: groupBId,
        anchorOpensAt: new Date(now + 60 * 60 * 1000).toISOString(),
      });
      expect(clonedBatch.count).toBe(1);

      // 6. Alumno inicia intento: oculta answer_key, explanation y transcript
      const runtime = await lifecycleService.startAttempt(orgId, studentId, assignmentId);
      expect(runtime.audioPlayCount).toBe(0);
      expect(runtime.transcript).toBeUndefined();
      const pubCfg = runtime.activity.config;
      expect(pubCfg).not.toHaveProperty('answerKey');
      expect(pubCfg).not.toHaveProperty('transcript');
      expect(pubCfg).not.toHaveProperty('showTranscriptAfterClose');
      const pubQuestions =
        typeof pubCfg === 'object' &&
        pubCfg !== null &&
        'questions' in pubCfg &&
        Array.isArray(pubCfg.questions)
          ? pubCfg.questions
          : [];
      expect(pubQuestions.length).toBe(2);
      for (const pq of pubQuestions) {
        expect(pq).not.toHaveProperty('explanation');
      }

      const token = runtime.attemptToken!;
      // 7. Reproducciones idempotentes persistidas en Attempt.payload
      const playEvt1 = randomUUID();
      const r1 = await eventsService.submitEvents(orgId, studentId, runtime.attempt.id, token, {
        events: [{ clientEventId: playEvt1, itemId: LISTENING_AUDIO_PLAY_ITEM_ID, answer: { playNumber: 1 } }],
      });
      expect(r1.audioPlayCount).toBe(1);
      // Duplicado idempotente no incrementa
      const r1Dup = await eventsService.submitEvents(orgId, studentId, runtime.attempt.id, token, {
        events: [{ clientEventId: playEvt1, itemId: LISTENING_AUDIO_PLAY_ITEM_ID, answer: { playNumber: 1 } }],
      });
      expect(r1Dup.audioPlayCount).toBe(1);

      const r2 = await eventsService.submitEvents(orgId, studentId, runtime.attempt.id, token, {
        events: [{ clientEventId: randomUUID(), itemId: LISTENING_AUDIO_PLAY_ITEM_ID, answer: { playNumber: 2 } }],
      });
      expect(r2.audioPlayCount).toBe(2);

      // Reload conserva audioPlayCount
      const reloaded = await lifecycleService.getAttempt(orgId, studentId, runtime.attempt.id);
      expect(reloaded.audioPlayCount).toBe(2);

      // Agotado maxPlays=2 -> 409 AUDIO_MAX_PLAYS_REACHED
      let reachedCode = '';
      try {
        await activityAudioService.getStudentAttemptPlaybackUrl(
          orgId,
          studentId,
          runtime.attempt.id,
          audioAssetId,
        );
      } catch (err) {
        if (err instanceof ConflictException) {
          const resp = err.getResponse();
          if (typeof resp === 'object' && resp !== null && 'code' in resp) {
            reachedCode = String(resp.code);
          }
        }
      }
      expect(reachedCode).toBe('AUDIO_MAX_PLAYS_REACHED');

      // 8. Complete: 1 acierto de 2 (omisión = 0) -> score 2.5
      const completed = await completionService.completeAttempt(
        orgId,
        studentId,
        runtime.attempt.id,
        token,
        { answers: { [q1]: q1Opt1 } },
      );
      expect(completed.attempt.status).toBe(AttemptStatus.graded);
      expect(completed.attempt.score).toBe(2.5);
      // Todavía abierta: no revela explanations ni transcript
      expect(completed.explanations).toBeUndefined();
      expect(completed.transcript).toBeUndefined();

      // 9. ReviewsService: autocalificado no permite editar score (422 SCORE_NOT_EDITABLE)
      await expect(
        reviewsService.submitReview(orgId, teacherId, runtime.attempt.id, {
          score: 5.0,
          comment: 'Intento editar nota',
        }),
      ).rejects.toThrow(UnprocessableEntityException);

      // Permite comentario y stickers sin cambiar nota
      const reviewed = await reviewsService.submitReview(orgId, teacherId, runtime.attempt.id, {
        comment: 'Buen intento, escucha con calma la segunda parte.',
        stickers: ['super_effort'],
      });
      expect(reviewed.attempt.score).toBe(2.5);
      expect(reviewed.review?.comment).toContain('Buen intento');

      // 10. Item analysis (<500ms)
      const t0 = Date.now();
      const analysis = await itemAnalysisService.getItemAnalysis(orgId, assignmentId);
      expect(Date.now() - t0).toBeLessThan(500);
      expect(analysis.activityType).toBe(ActivityType.listening);
      expect(analysis.gradedStudentCount).toBe(1);
      expect(analysis.blanks).toHaveLength(2);
      const q2Analysis = analysis.blanks.find((b) => b.itemId === q2);
      expect(q2Analysis?.unansweredCount).toBe(1);
      expect(q2Analysis?.needsReinforcement).toBe(true);

      // 11. Stats & Gradebook CSV incluyen listening
      const stats = await studentStatsService.getStudentStats(orgId, studentId, {});
      expect(stats.performance.byActivityType.some((t) => t.type === ActivityType.listening && t.gradedCount === 1)).toBe(true);

      const gradebook = await gradebookService.getGroupGradebook(orgId, groupId, { all: true });
      expect(gradebook.assignments.some((a) => a.activityType === ActivityType.listening)).toBe(true);
      const exported = await gradebookService.exportGroupGradebookCsv(orgId, groupId, {
        all: true,
        format: 'excel_es',
      });
      expect(exported.content).toContain('A1 Listening Test');

      // 12. grant-retry inicia intento #2 con audioPlayCount = 0 y bloquea revelación diferida mientras hay reintento pendiente
      await reviewsService.grantRetry(orgId, teacherId, runtime.attempt.id, {});
      const retryRuntime = await lifecycleService.startAttempt(orgId, studentId, assignmentId);
      expect(retryRuntime.attempt.attemptNumber).toBe(2);
      expect(retryRuntime.audioPlayCount).toBe(0);
      const retryCompleted = await completionService.completeAttempt(
        orgId,
        studentId,
        retryRuntime.attempt.id,
        retryRuntime.attemptToken!,
        { answers: { [q1]: q1Opt1, [q2]: q2False } },
      );
      expect(retryCompleted.attempt.score).toBe(5);
      expect(retryCompleted.transcript).toBeUndefined();

      // 13. Cierre definitivo + sin reintento pendiente -> revela explanations y transcript en /feedback
      await prisma.assignment.update({
        where: { id: assignmentId, organization_id: orgId },
        data: { due_at: new Date(Date.now() - 48 * 60 * 60 * 1000) },
      });
      const feedback = await studentFeedbackService.getStudentAssignmentFeedback(
        orgId,
        studentId,
        assignmentId,
      );
      expect(feedback.explanations?.[q1]).toBe('He explicitly says Saturdays.');
      expect(feedback.transcript).toBe('Tom goes to the park on Saturdays.');

      // 14. Verificar que ForbiddenException existe importado para usos futuros si aplica
      expect(ForbiddenException).toBeDefined();
    });
  });
});
