-- CreateEnum
CREATE TYPE "AnnouncementTargetScope" AS ENUM ('all', 'targeted');

-- CreateEnum
CREATE TYPE "AnnouncementAttachmentKind" AS ENUM ('image', 'pdf');

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "title" TEXT,
    "body" TEXT NOT NULL,
    "target_scope" "AnnouncementTargetScope" NOT NULL,
    "links" JSONB NOT NULL DEFAULT '[]',
    "is_pinned" BOOLEAN NOT NULL DEFAULT false,
    "pinned_at" TIMESTAMPTZ,
    "edited_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_groups" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "announcement_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_students" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "announcement_students_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_attachments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "announcement_id" UUID,
    "kind" "AnnouncementAttachmentKind" NOT NULL,
    "original_filename" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'pending_upload',
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "announcement_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcement_reads" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "announcement_id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "read_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "announcement_reads_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "announcements_organization_id_is_pinned_pinned_at_created_at_idx" ON "announcements"("organization_id", "is_pinned", "pinned_at", "created_at");

-- CreateIndex
CREATE INDEX "announcements_organization_id_target_scope_created_at_idx" ON "announcements"("organization_id", "target_scope", "created_at");

-- CreateIndex
CREATE INDEX "announcements_created_by_idx" ON "announcements"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_groups_announcement_id_group_id_key" ON "announcement_groups"("announcement_id", "group_id");

-- CreateIndex
CREATE INDEX "announcement_groups_organization_id_group_id_idx" ON "announcement_groups"("organization_id", "group_id");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_students_announcement_id_student_id_key" ON "announcement_students"("announcement_id", "student_id");

-- CreateIndex
CREATE INDEX "announcement_students_organization_id_student_id_idx" ON "announcement_students"("organization_id", "student_id");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_attachments_key_key" ON "announcement_attachments"("key");

-- CreateIndex
CREATE INDEX "announcement_attachments_organization_id_announcement_id_idx" ON "announcement_attachments"("organization_id", "announcement_id");

-- CreateIndex
CREATE INDEX "announcement_attachments_organization_id_status_created_at_idx" ON "announcement_attachments"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "announcement_attachments_uploaded_by_idx" ON "announcement_attachments"("uploaded_by");

-- CreateIndex
CREATE UNIQUE INDEX "announcement_reads_announcement_id_student_id_key" ON "announcement_reads"("announcement_id", "student_id");

-- CreateIndex
CREATE INDEX "announcement_reads_organization_id_student_id_read_at_idx" ON "announcement_reads"("organization_id", "student_id", "read_at");

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_groups" ADD CONSTRAINT "announcement_groups_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_groups" ADD CONSTRAINT "announcement_groups_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_groups" ADD CONSTRAINT "announcement_groups_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_students" ADD CONSTRAINT "announcement_students_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_students" ADD CONSTRAINT "announcement_students_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_students" ADD CONSTRAINT "announcement_students_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_attachments" ADD CONSTRAINT "announcement_attachments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_attachments" ADD CONSTRAINT "announcement_attachments_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_attachments" ADD CONSTRAINT "announcement_attachments_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_announcement_id_fkey" FOREIGN KEY ("announcement_id") REFERENCES "announcements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcement_reads" ADD CONSTRAINT "announcement_reads_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill idempotente del FeatureFlag announcements (enabled = true) por organización (SPEC-16 RF-1, decisión 159)
INSERT INTO "feature_flags" ("id", "organization_id", "key", "enabled", "config", "created_at", "updated_at")
SELECT gen_random_uuid(), "id", 'announcements', true, '{}'::jsonb, NOW(), NOW()
FROM "organizations"
ON CONFLICT ("organization_id", "key") DO NOTHING;
