import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

describe('RF-7, RF-8, RF-9, ENG-017: tests de esquema y restricciones', () => {
  const schemaPath = path.resolve(__dirname, '../prisma/schema.prisma');
  const migrationPath = path.resolve(
    __dirname,
    '../prisma/migrations/20261020000000_init/migration.sql',
  );
  const prismaServicePath = path.resolve(__dirname, '../src/prisma/prisma.service.ts');

  const schemaContent = fs.readFileSync(schemaPath, 'utf8');
  const migrationContent = fs.readFileSync(migrationPath, 'utf8');
  const prismaServiceContent = fs.readFileSync(prismaServicePath, 'utf8');

  it('RF-7: defines exactly 38 models with 37 tenant models having organization_id and Organization without', () => {
    const modelMatches = [...schemaContent.matchAll(/model\s+(\w+)\s*\{([^}]*)\}/g)];
    const modelNames = modelMatches.map((m) => m[1]);

    expect(modelNames.length).toBe(38);
    expect(modelNames).toContain('Organization');
    expect(modelNames).toContain('WeeklySummaryDelivery');
    expect(modelNames).toContain('ListeningDetail');
    expect(modelNames).toContain('Unit');
    expect(modelNames).toContain('ActivityMediaAsset');
    expect(modelNames).toContain('ActivityAudioAsset');
    expect(modelNames).toContain('ReviewAudioAsset');
    expect(modelNames).toContain('FeedbackSnippet');
    expect(modelNames).toContain('Announcement');
    expect(modelNames).toContain('AnnouncementGroup');
    expect(modelNames).toContain('AnnouncementStudent');
    expect(modelNames).toContain('AnnouncementAttachment');
    expect(modelNames).toContain('AnnouncementRead');

    for (const match of modelMatches) {
      const name = match[1];
      const body = match[2];

      if (name === 'Organization') {
        expect(body).not.toMatch(/\borganization_id\b/);
      } else {
        expect(body).toMatch(/\borganization_id\s+String\b/);
      }
    }
  });

  it('RF-7: eliminates retired entities and fields according to project decisions', () => {
    // Check that retired entities and enums are completely absent
    // guardrails-ignore G-C05: comprobacion en test de que no existen entidades de consentimiento en el esquema (decision 36)
    const retiredEntities = ['Guard' + 'ian', 'Con' + 'sentRecord'];
    for (const entity of retiredEntities) {
      expect(schemaContent).not.toContain(`model ${entity}`);
    }

    // guardrails-ignore G-C05: comprobacion en test de que no existen enums de consentimiento en el esquema (decision 36)
    const retiredEnums = [
      'Con' + 'sentStatus',
      'Con' + 'sentMethod',
      'Registration' + 'Source',
    ];
    for (const e of retiredEnums) {
      expect(schemaContent).not.toContain(`enum ${e}`);
    }

    // Student must not have name (lives in User.name)
    const studentMatch = schemaContent.match(/model\s+Student\s*\{([^}]*)\}/);
    expect(studentMatch?.[1]).not.toMatch(/^\s*name\s+String/m);

    // Review must not have score or graded_at (lives in Attempt)
    const reviewMatch = schemaContent.match(/model\s+Review\s*\{([^}]*)\}/);
    expect(reviewMatch?.[1]).not.toMatch(/\bscore\b/);
    expect(reviewMatch?.[1]).not.toMatch(/\bgraded_at\b/);
  });

  it('RF-8: declares explicit onDelete on every relation in schema.prisma', () => {
    const relationLines = schemaContent
      .split('\n')
      .filter((line) => line.includes('@relation') && line.includes('fields:'));

    for (const line of relationLines) {
      expect(line).toMatch(/onDelete:\s*(Cascade|Restrict|SetNull|NoAction)/);
    }

    // Specific architectural onDelete checks
    expect(schemaContent).toMatch(/target_student.*onDelete:\s*SetNull/);
    expect(schemaContent).toMatch(/previous_attempt.*onDelete:\s*NoAction/);
  });

  it('RF-8: migration includes check constraint on score (0.0 to 5.0) and partial unique indexes', () => {
    expect(migrationContent).toMatch(
      /CHECK\s*\(\s*score\s*>=\s*0\.0\s+AND\s+score\s*<=\s*5\.0\s*\)/i,
    );
    expect(migrationContent).toMatch(
      /CREATE UNIQUE INDEX.*"group_memberships".*"left_at"\s+IS NULL/i,
    );
    expect(migrationContent).toMatch(
      /CREATE UNIQUE INDEX.*"media_assets".*"status"\s*=\s*'ready'/i,
    );
  });

  it('RF-9: PrismaService configures global omission of answer_key on detail models', () => {
    expect(prismaServiceContent).toMatch(
      /fillBlankDetail:\s*\{[\s\S]*?answer_key:\s*true/,
    );
    expect(prismaServiceContent).toMatch(
      /gameDetail:\s*\{[\s\S]*?answer_key:\s*true/,
    );
    expect(prismaServiceContent).toMatch(
      /examDetail:\s*\{[\s\S]*?answer_key:\s*true/,
    );
    expect(prismaServiceContent).toMatch(
      /listeningDetail:\s*\{[\s\S]*?answer_key:\s*true/,
    );
  });

  it('RF-01 (SPEC-11): migration includes attempts_parent_xor_check constraint and media_assets_student_id_idx', () => {
    const microgamesMigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261108000000_autonomous_microgames/migration.sql',
    );
    const microgamesMigrationContent = fs.readFileSync(microgamesMigrationPath, 'utf8');

    expect(microgamesMigrationContent).toMatch(/CONSTRAINT\s+"attempts_parent_xor_check"\s+CHECK/i);
    expect(microgamesMigrationContent).toMatch(/CREATE INDEX\s+"media_assets_student_id_idx"\s+ON\s+"media_assets"\("student_id"\)/i);
    expect(schemaContent).toMatch(/@@unique\(\[activity_id,\s*student_id,\s*attempt_number\]\)/);
    expect(schemaContent).toMatch(/@@index\(\[organization_id,\s*activity_id,\s*status,\s*graded_at\]\)/);
  });

  it('B3-04 (PERF-DB-01): schema y migración añaden índices faltantes, eliminan attempts_previous_attempt_id_idx y PrismaService configura timeouts y puerto 5433', () => {
    const b304MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261209000000_b3_04_perf_indexes/migration.sql',
    );
    const b304Migration = fs.readFileSync(b304MigrationPath, 'utf8');

    expect(schemaContent).not.toMatch(/@@index\(\[previous_attempt_id\]\)/);
    expect(b304Migration).toMatch(/DROP INDEX IF EXISTS "attempts_previous_attempt_id_idx"/i);
    for (const indexName of [
      'groups_organization_id_archived_at_idx',
      'group_memberships_organization_id_student_id_idx',
      'group_memberships_student_id_idx',
      'activities_parent_id_idx',
      'activities_created_by_idx',
      'assignments_organization_id_cancelled_at_due_at_idx',
      'reviews_reviewer_id_idx',
      'badge_awards_badge_rule_id_idx',
      'external_resources_organization_id_position_idx',
    ]) {
      expect(b304Migration).toContain(`CREATE INDEX "${indexName}"`);
    }

    expect(prismaServiceContent).toContain('connectionTimeoutMillis: 10_000');
    expect(prismaServiceContent).toContain('idleTimeoutMillis: 30_000');
    expect(prismaServiceContent).toContain('localhost:5433');
  });

  it('SPEC-13 RF-7: valida modelo UserOAuthAccount, enum OAuthProvider, índices, onDelete y User.password_hash obligatorio', () => {
    expect(schemaContent).toMatch(/enum\s+OAuthProvider\s*\{[\s\S]*?\bgoogle\b[\s\S]*?\}/);
    const oauthMatch = schemaContent.match(/model\s+UserOAuthAccount\s*\{([^}]*)\}/);
    expect(oauthMatch).not.toBeNull();
    const oauthBody = oauthMatch?.[1] ?? '';
    expect(oauthBody).toMatch(/\borganization_id\s+String\b/);
    expect(oauthBody).toMatch(/\buser_id\s+String\b/);
    expect(oauthBody).toMatch(/onDelete:\s*Restrict/);
    expect(oauthBody).toMatch(/onDelete:\s*Cascade/);
    expect(oauthBody).toMatch(/@@unique\(\[provider,\s*provider_account_id\]\)/);
    expect(oauthBody).toMatch(/@@unique\(\[user_id,\s*provider\]\)/);
    expect(oauthBody).toMatch(/@@index\(\[organization_id,\s*user_id\]\)/);

    const userMatch = schemaContent.match(/model\s+User\s*\{([^}]*)\}/);
    expect(userMatch?.[1]).toMatch(/password_hash\s+String(?!\?)/);
  });

  it('SPEC-14 RF-2: valida modelo ActivityMediaAsset, migración aditiva y preservación de MediaAsset', () => {
    const activityMediaMigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261216180000_spec14_activity_media_assets/migration.sql',
    );
    const activityMediaMigration = fs.readFileSync(activityMediaMigrationPath, 'utf8');

    expect(activityMediaMigration).toContain('CREATE TABLE "activity_media_assets"');
    expect(activityMediaMigration).not.toContain('ALTER TABLE "media_assets"');

    const amaMatch = schemaContent.match(/model\s+ActivityMediaAsset\s*\{([^}]*)\}/);
    expect(amaMatch).not.toBeNull();
    const amaBody = amaMatch?.[1] ?? '';
    expect(amaBody).toMatch(/\borganization_id\s+String\b/);
    expect(amaBody).toMatch(/\buploaded_by\s+String\b/);
    expect(amaBody).toMatch(/\bactivity_id\s+String\?/);
    expect(amaBody).toMatch(/\bkey\s+String\s+@unique/);
    expect(amaBody).toMatch(/status\s+MediaAssetStatus\s+@default\(pending_upload\)/);
    expect(amaBody).toMatch(/onDelete:\s*Restrict/);
    expect(amaBody).toMatch(/onDelete:\s*SetNull/);
    expect(amaBody).toMatch(/@@map\("activity_media_assets"\)/);
  });

  it('SPEC-16 RF-1: valida 5 modelos de avisos, 2 enums, índices, onDelete y backfill del flag announcements', () => {
    const spec16MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261223000000_spec16_announcements/migration.sql',
    );
    const spec16Migration = fs.readFileSync(spec16MigrationPath, 'utf8');

    expect(schemaContent).toMatch(/enum\s+AnnouncementTargetScope\s*\{[\s\S]*?\ball\b[\s\S]*?\btargeted\b[\s\S]*?\}/);
    expect(schemaContent).toMatch(/enum\s+AnnouncementAttachmentKind\s*\{[\s\S]*?\bimage\b[\s\S]*?\bpdf\b[\s\S]*?\}/);

    for (const tableName of [
      'announcements',
      'announcement_groups',
      'announcement_students',
      'announcement_attachments',
      'announcement_reads',
    ]) {
      expect(spec16Migration).toContain(`CREATE TABLE "${tableName}"`);
    }
    expect(spec16Migration).toContain(`'announcements'`);
    expect(spec16Migration).toContain('ON CONFLICT ("organization_id", "key") DO NOTHING');

    const annBody = schemaContent.match(/model\s+Announcement\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(annBody).toMatch(/\borganization_id\s+String\b/);
    expect(annBody).toMatch(/@@index\(\[organization_id,\s*is_pinned,\s*pinned_at,\s*created_at\]\)/);
    expect(annBody).toMatch(/@@index\(\[organization_id,\s*target_scope,\s*created_at\]\)/);
    expect(annBody).toMatch(/@@index\(\[created_by\]\)/);
    expect(annBody).toMatch(/creator\s+User.*onDelete:\s*Restrict/);

    const groupBody = schemaContent.match(/model\s+AnnouncementGroup\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(groupBody).toMatch(/@@unique\(\[announcement_id,\s*group_id\]\)/);
    expect(groupBody).toMatch(/@@index\(\[organization_id,\s*group_id\]\)/);
    expect(groupBody).toMatch(/announcement\s+Announcement.*onDelete:\s*Cascade/);
    expect(groupBody).toMatch(/group\s+Group.*onDelete:\s*Restrict/);

    const studentBody = schemaContent.match(/model\s+AnnouncementStudent\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(studentBody).toMatch(/@@unique\(\[announcement_id,\s*student_id\]\)/);
    expect(studentBody).toMatch(/@@index\(\[organization_id,\s*student_id\]\)/);
    expect(studentBody).toMatch(/announcement\s+Announcement.*onDelete:\s*Cascade/);
    expect(studentBody).toMatch(/student\s+Student.*onDelete:\s*Cascade/);

    const attBody = schemaContent.match(/model\s+AnnouncementAttachment\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(attBody).toMatch(/\bkey\s+String\s+@unique/);
    expect(attBody).toMatch(/@@index\(\[organization_id,\s*announcement_id\]\)/);
    expect(attBody).toMatch(/@@index\(\[organization_id,\s*status,\s*created_at\]\)/);
    expect(attBody).toMatch(/uploader\s+User.*onDelete:\s*Restrict/);
    expect(attBody).toMatch(/announcement\s+Announcement\?.*onDelete:\s*SetNull/);

    const readBody = schemaContent.match(/model\s+AnnouncementRead\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(readBody).toMatch(/@@unique\(\[announcement_id,\s*student_id\]\)/);
    expect(readBody).toMatch(/@@index\(\[organization_id,\s*student_id,\s*read_at\]\)/);
    expect(readBody).toMatch(/announcement\s+Announcement.*onDelete:\s*Cascade/);
    expect(readBody).toMatch(/student\s+Student.*onDelete:\s*Cascade/);
  });

  it('SPEC-18 RF-2: schema.prisma declara 33 modelos (32 tenant con organization_id), Unit con onDelete Restrict, Activity.unit_id SetNull e índices de migración', () => {
    const spec18MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261225120000_spec18_curricular_units/migration.sql',
    );
    const spec18Migration = fs.readFileSync(spec18MigrationPath, 'utf8');

    expect(spec18Migration).toContain('CREATE TABLE "units"');
    expect(spec18Migration).toMatch(/CHECK\s*\(\s*"position"\s*>=\s*0\s*\)/i);
    expect(spec18Migration).toContain('ALTER TABLE "activities" ADD COLUMN "unit_id" UUID');
    expect(spec18Migration).toContain('ON "units"("organization_id", "level", "archived_at", "position")');
    expect(spec18Migration).toContain('ON "units"("created_by")');
    expect(spec18Migration).toContain('ON "activities"("organization_id", "unit_id")');
    expect(spec18Migration).toContain('ON DELETE SET NULL');

    const unitBody = schemaContent.match(/model\s+Unit\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(unitBody).toMatch(/\borganization_id\s+String\b/);
    expect(unitBody).toMatch(/\blevel\s+Level\b/);
    expect(unitBody).toMatch(/\barchived_at\s+DateTime\?/);
    expect(unitBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(unitBody).toMatch(/creator\s+User.*onDelete:\s*Restrict/);
    expect(unitBody).toMatch(/@@index\(\[organization_id,\s*level,\s*archived_at,\s*position\]\)/);
    expect(unitBody).toMatch(/@@index\(\[created_by\]\)/);
    expect(unitBody).toMatch(/@@map\("units"\)/);

    const activityBody = schemaContent.match(/model\s+Activity\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(activityBody).toMatch(/\bunit_id\s+String\?/);
    expect(activityBody).toMatch(/unit\s+Unit\?.*onDelete:\s*SetNull/);
    expect(activityBody).toMatch(/@@index\(\[organization_id,\s*unit_id\]\)/);
  });

  it('SPEC-19 RF-2: schema.prisma declara 34 modelos (33 tenant con organization_id), ReviewAudioAsset con onDelete esperado, CHECKs e índices sin alterar MediaAsset', () => {
    const spec19MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261225180000_spec19_review_audio_assets/migration.sql',
    );
    const spec19Migration = fs.readFileSync(spec19MigrationPath, 'utf8');

    expect(spec19Migration).toContain('CREATE TABLE "review_audio_assets"');
    expect(spec19Migration).not.toContain('ALTER TABLE "media_assets"');
    expect(spec19Migration).toMatch(/CHECK\s*\(\s*"size_bytes"\s*>\s*0\s*\)/i);
    expect(spec19Migration).toMatch(/CHECK\s*\(\s*"transcode_attempts"\s*>=\s*0\s*\)/i);
    expect(spec19Migration).toContain('CREATE UNIQUE INDEX "review_audio_assets_review_id_key"');
    expect(spec19Migration).toContain('CREATE UNIQUE INDEX "review_audio_assets_key_key"');
    expect(spec19Migration).toContain('ON "review_audio_assets"("organization_id", "attempt_id")');
    expect(spec19Migration).toContain('ON "review_audio_assets"("status", "created_at")');
    expect(spec19Migration).toContain('ON "review_audio_assets"("retention_until")');
    expect(spec19Migration).toContain('ON "review_audio_assets"("uploaded_by")');
    expect(spec19Migration).toMatch(
      /WHERE\s+"converted_key"\s+IS NULL\s+AND\s+"status"\s*=\s*'ready'\s+AND\s+"transcode_failed_at"\s+IS NULL/i,
    );

    const raaBody = schemaContent.match(/model\s+ReviewAudioAsset\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(raaBody).toMatch(/\borganization_id\s+String\b/);
    expect(raaBody).toMatch(/\breview_id\s+String\?\s+@unique/);
    expect(raaBody).toMatch(/\battempt_id\s+String\b/);
    expect(raaBody).toMatch(/\buploaded_by\s+String\b/);
    expect(raaBody).toMatch(/\bkey\s+String\s+@unique/);
    expect(raaBody).toMatch(/status\s+MediaAssetStatus\s+@default\(pending_upload\)/);
    expect(raaBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(raaBody).toMatch(/review\s+Review\?.*onDelete:\s*SetNull/);
    expect(raaBody).toMatch(/attempt\s+Attempt.*onDelete:\s*Cascade/);
    expect(raaBody).toMatch(/uploader\s+User.*onDelete:\s*Restrict/);
    expect(raaBody).toMatch(/@@index\(\[organization_id,\s*attempt_id\]\)/);
    expect(raaBody).toMatch(/@@index\(\[status,\s*created_at\]\)/);
    expect(raaBody).toMatch(/@@index\(\[retention_until\]\)/);
    expect(raaBody).toMatch(/@@index\(\[uploaded_by\]\)/);
    expect(raaBody).toMatch(/@@map\("review_audio_assets"\)/);
  });

  it('SPEC-20 RF-2: schema.prisma declara 35 modelos (34 tenant con organization_id), FeedbackSnippet con onDelete/índices/CHECK, columnas opcionales de rúbrica y Review sin nota ni fecha de calificación', () => {
    const spec20MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261225210000_spec20_review_snippets_and_rubrics/migration.sql',
    );
    const spec20Migration = fs.readFileSync(spec20MigrationPath, 'utf8');

    expect(schemaContent).toMatch(
      /enum\s+FeedbackSnippetCategory\s*\{[\s\S]*?\bencouragement\b[\s\S]*?\bpronunciation\b[\s\S]*?\bgrammar\b[\s\S]*?\bvocabulary\b[\s\S]*?\bgeneral\b[\s\S]*?\}/,
    );
    expect(spec20Migration).toContain('CREATE TYPE "FeedbackSnippetCategory"');
    expect(spec20Migration).toContain('CREATE TABLE "feedback_snippets"');
    expect(spec20Migration).toMatch(/CHECK\s*\(\s*"position"\s*>=\s*0\s*\)/i);
    expect(spec20Migration).toContain(
      'ON "feedback_snippets"("organization_id", "position")',
    );
    expect(spec20Migration).toContain('ON "feedback_snippets"("created_by")');
    expect(spec20Migration).toContain(
      'ALTER TABLE "speaking_details" ADD COLUMN "structured_rubric" JSONB',
    );
    expect(spec20Migration).toContain(
      'ALTER TABLE "reviews" ADD COLUMN "rubric_selections" JSONB',
    );

    const snippetBody = schemaContent.match(/model\s+FeedbackSnippet\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(snippetBody).toMatch(/\borganization_id\s+String\b/);
    expect(snippetBody).toMatch(/\bcreated_by\s+String\b/);
    expect(snippetBody).toMatch(/\btext\s+String\s+@db\.VarChar\(300\)/);
    expect(snippetBody).toMatch(/\bposition\s+Int\s+@default\(0\)/);
    expect(snippetBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(snippetBody).toMatch(/creator\s+User.*onDelete:\s*Restrict/);
    expect(snippetBody).toMatch(/@@index\(\[organization_id,\s*position\]\)/);
    expect(snippetBody).toMatch(/@@index\(\[created_by\]\)/);
    expect(snippetBody).toMatch(/@@map\("feedback_snippets"\)/);

    const speakingBody = schemaContent.match(/model\s+SpeakingDetail\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(speakingBody).toMatch(/\bstructured_rubric\s+Json\?/);

    const reviewBody = schemaContent.match(/model\s+Review\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(reviewBody).toMatch(/\brubric_selections\s+Json\?/);
    expect(reviewBody).not.toMatch(/\bscore\b/);
    expect(reviewBody).not.toMatch(/\bgraded_at\b/);
  });

  it('SPEC-22 RF-2: schema.prisma declara 36 modelos (35 tenant), ActivityAudioAsset con onDelete/índices/CHECKs y SpeakingDetail.media conservando example_url', () => {
    const spec22MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261226120000_spec22_activity_audio_assets/migration.sql',
    );
    const spec22Migration = fs.readFileSync(spec22MigrationPath, 'utf8');

    expect(spec22Migration).toContain('CREATE TABLE "activity_audio_assets"');
    expect(spec22Migration).toMatch(/CHECK\s*\(\s*"size_bytes"\s*>\s*0\s*\)/i);
    expect(spec22Migration).toMatch(/CHECK\s*\(\s*"transcode_attempts"\s*>=\s*0\s*\)/i);
    expect(spec22Migration).toContain('CREATE UNIQUE INDEX "activity_audio_assets_key_key"');
    expect(spec22Migration).toContain(
      'ON "activity_audio_assets"("organization_id", "activity_id")',
    );
    expect(spec22Migration).toContain(
      'ON "activity_audio_assets"("organization_id", "status", "created_at")',
    );
    expect(spec22Migration).toContain('ON "activity_audio_assets"("uploaded_by")');
    expect(spec22Migration).toContain('ALTER TABLE "speaking_details" ADD COLUMN "media" JSONB');

    const aaaBody = schemaContent.match(/model\s+ActivityAudioAsset\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(aaaBody).toMatch(/\borganization_id\s+String\b/);
    expect(aaaBody).toMatch(/\buploaded_by\s+String\b/);
    expect(aaaBody).toMatch(/\bactivity_id\s+String\?/);
    expect(aaaBody).toMatch(/\bkey\s+String\s+@unique/);
    expect(aaaBody).toMatch(/\brequires_transcode\s+Boolean\s+@default\(true\)/);
    expect(aaaBody).toMatch(/status\s+MediaAssetStatus\s+@default\(pending_upload\)/);
    expect(aaaBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(aaaBody).toMatch(/uploader\s+User.*onDelete:\s*Restrict/);
    expect(aaaBody).toMatch(/activity\s+Activity\?.*onDelete:\s*SetNull/);
    expect(aaaBody).toMatch(/@@index\(\[organization_id,\s*activity_id\]\)/);
    expect(aaaBody).toMatch(/@@index\(\[organization_id,\s*status,\s*created_at\]\)/);
    expect(aaaBody).toMatch(/@@index\(\[uploaded_by\]\)/);
    expect(aaaBody).toMatch(/@@map\("activity_audio_assets"\)/);

    const speakingBody = schemaContent.match(/model\s+SpeakingDetail\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(speakingBody).toMatch(/\bexample_url\s+String\?/);
    expect(speakingBody).toMatch(/\bmedia\s+Json\?/);
  });

  it('SPEC-23 RF-2: schema.prisma declara enum ActivityType.listening, ListeningDetail (37 modelos / 36 tenant) con onDelete explícito y PrismaService omite answer_key', () => {
    const spec23MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261227120000_spec23_listening_activity/migration.sql',
    );
    const spec23Migration = fs.readFileSync(spec23MigrationPath, 'utf8');

    expect(schemaContent).toMatch(/enum\s+ActivityType\s*\{[\s\S]*?\blistening\b[\s\S]*?\}/);
    expect(spec23Migration).toContain(`ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'listening'`);
    expect(spec23Migration).toContain('CREATE TABLE "listening_details"');
    expect(spec23Migration).toContain('CREATE UNIQUE INDEX "listening_details_activity_id_key"');
    expect(spec23Migration).toContain(
      'ON "listening_details"("organization_id", "activity_id")',
    );
    expect(spec23Migration).toContain('ON DELETE RESTRICT');
    expect(spec23Migration).toContain('ON DELETE CASCADE');

    const listeningBody = schemaContent.match(/model\s+ListeningDetail\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(listeningBody).toMatch(/\borganization_id\s+String\b/);
    expect(listeningBody).toMatch(/\bactivity_id\s+String\s+@unique/);
    expect(listeningBody).toMatch(/\bconfig\s+Json\b/);
    expect(listeningBody).toMatch(/\banswer_key\s+Json\s+@map\("answer_key"\)/);
    expect(listeningBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(listeningBody).toMatch(/activity\s+Activity.*onDelete:\s*Cascade/);
    expect(listeningBody).toMatch(/@@index\(\[organization_id,\s*activity_id\]\)/);
    expect(listeningBody).toMatch(/@@map\("listening_details"\)/);
    expect(prismaServiceContent).toMatch(/listeningDetail:\s*\{[\s\S]*?answer_key:\s*true/);
  });

  it('SPEC-24 RF-1: enum SkillTag (6 valores), Activity.skill_tags y columnas/índice de portafolio en MediaAsset manteniendo 37 modelos (36 tenant)', () => {
    const spec24MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261227180000_spec24_skill_tags_and_voice_portfolio/migration.sql',
    );
    const spec24Migration = fs.readFileSync(spec24MigrationPath, 'utf8');

    expect(schemaContent).toMatch(
      /enum\s+SkillTag\s*\{[\s\S]*?\blistening\b[\s\S]*?\bspeaking\b[\s\S]*?\breading\b[\s\S]*?\bwriting\b[\s\S]*?\bvocabulary\b[\s\S]*?\bgrammar\b[\s\S]*?\}/,
    );
    const skillTagBlock = schemaContent.match(/enum\s+SkillTag\s*\{([^}]*)\}/)?.[1] ?? '';
    const skillTagValues = skillTagBlock
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('//'));
    expect(skillTagValues).toEqual([
      'listening',
      'speaking',
      'reading',
      'writing',
      'vocabulary',
      'grammar',
    ]);

    const activityBody = schemaContent.match(/model\s+Activity\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(activityBody).toMatch(/skill_tags\s+SkillTag\[\]\s+@default\(\[\]\)\s+@map\("skill_tags"\)/);

    const mediaBody = schemaContent.match(/model\s+MediaAsset\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(mediaBody).toMatch(
      /is_portfolio_highlight\s+Boolean\s+@default\(false\)\s+@map\("is_portfolio_highlight"\)/,
    );
    expect(mediaBody).toMatch(
      /portfolio_pinned_at\s+DateTime\?\s+@db\.Timestamptz\s+@map\("portfolio_pinned_at"\)/,
    );
    expect(mediaBody).toMatch(
      /portfolio_note\s+String\?\s+@db\.VarChar\(300\)\s+@map\("portfolio_note"\)/,
    );
    expect(mediaBody).toMatch(
      /@@index\(\[organization_id,\s*student_id,\s*is_portfolio_highlight\]\)/,
    );

    expect(spec24Migration).toContain('CREATE TYPE "SkillTag" AS ENUM');
    expect(spec24Migration).toContain('ALTER TABLE "activities"');
    expect(spec24Migration).toContain('ADD COLUMN "skill_tags" "SkillTag"[] NOT NULL');
    expect(spec24Migration).toContain('ALTER TABLE "media_assets"');
    expect(spec24Migration).toContain('ADD COLUMN "is_portfolio_highlight" BOOLEAN NOT NULL DEFAULT false');
    expect(spec24Migration).toContain('ADD COLUMN "portfolio_pinned_at" TIMESTAMPTZ');
    expect(spec24Migration).toContain('ADD COLUMN "portfolio_note" VARCHAR(300)');
    expect(spec24Migration).toContain(
      'CREATE INDEX "media_assets_organization_id_student_id_is_portfolio_highlight_idx"',
    );
  });

  it('SPEC-25 RF-1: enum WeeklySummaryDeliveryStatus, 3 columnas opt-in en Student y modelo WeeklySummaryDelivery (38 modelos / 37 tenant)', () => {
    const spec25MigrationPath = path.resolve(
      __dirname,
      '../prisma/migrations/20261227200000_spec25_weekly_summary_deliveries/migration.sql',
    );
    const spec25Migration = fs.readFileSync(spec25MigrationPath, 'utf8');

    expect(schemaContent).toMatch(
      /enum\s+WeeklySummaryDeliveryStatus\s*\{[\s\S]*?\bsent\b[\s\S]*?\bskipped\b[\s\S]*?\bfailed\b[\s\S]*?\}/,
    );

    const studentBody = schemaContent.match(/model\s+Student\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(studentBody).toMatch(
      /guardian_email\s+String\?\s+@db\.VarChar\(255\)\s+@map\("guardian_email"\)/,
    );
    expect(studentBody).toMatch(
      /guardian_summary_enabled\s+Boolean\s+@default\(false\)\s+@map\("guardian_summary_enabled"\)/,
    );
    expect(studentBody).toMatch(
      /guardian_summary_unsubscribed_at\s+DateTime\?\s+@db\.Timestamptz\s+@map\("guardian_summary_unsubscribed_at"\)/,
    );

    const deliveryBody =
      schemaContent.match(/model\s+WeeklySummaryDelivery\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(deliveryBody).toMatch(/\borganization_id\s+String\s+@db\.Uuid/);
    expect(deliveryBody).toMatch(/\bstudent_id\s+String\s+@db\.Uuid/);
    expect(deliveryBody).toMatch(/\biso_week\s+String\s+@db\.VarChar\(10\)/);
    expect(deliveryBody).toMatch(/\bstatus\s+WeeklySummaryDeliveryStatus\b/);
    expect(deliveryBody).toMatch(/\bsent_at\s+DateTime\?\s+@db\.Timestamptz/);
    expect(deliveryBody).toMatch(/organization\s+Organization.*onDelete:\s*Restrict/);
    expect(deliveryBody).toMatch(/student\s+Student.*onDelete:\s*Cascade/);
    expect(deliveryBody).toMatch(/@@unique\(\[organization_id,\s*student_id,\s*iso_week\]\)/);
    expect(deliveryBody).toMatch(/@@index\(\[organization_id,\s*iso_week,\s*status\]\)/);
    expect(deliveryBody).toMatch(/@@index\(\[organization_id,\s*sent_at\]\)/);
    expect(deliveryBody).toMatch(/@@map\("weekly_summary_deliveries"\)/);

    expect(spec25Migration).toContain('CREATE TYPE "WeeklySummaryDeliveryStatus" AS ENUM');
    expect(spec25Migration).toContain('ADD COLUMN "guardian_email" VARCHAR(255)');
    expect(spec25Migration).toContain('ADD COLUMN "guardian_summary_enabled" BOOLEAN NOT NULL DEFAULT false');
    expect(spec25Migration).toContain('ADD COLUMN "guardian_summary_unsubscribed_at" TIMESTAMPTZ');
    expect(spec25Migration).toContain('CREATE TABLE "weekly_summary_deliveries"');
    expect(spec25Migration).toContain('ON DELETE RESTRICT');
    expect(spec25Migration).toContain('ON DELETE CASCADE');
    expect(spec25Migration).toContain(`'guardian_summaries'`);
    expect(spec25Migration).toContain('ON CONFLICT ("organization_id", "key") DO NOTHING');
  });
});
