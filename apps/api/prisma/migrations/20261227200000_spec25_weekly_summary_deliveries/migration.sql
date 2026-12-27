-- SPEC-25 RF-1 (Decisión 168): Resúmenes semanales opcionales por correo a acudientes

-- CreateEnum
CREATE TYPE "WeeklySummaryDeliveryStatus" AS ENUM ('sent', 'skipped', 'failed');

-- AlterTable
ALTER TABLE "students"
  ADD COLUMN "guardian_email" VARCHAR(255),
  ADD COLUMN "guardian_summary_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "guardian_summary_unsubscribed_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "weekly_summary_deliveries" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "student_id" UUID NOT NULL,
  "iso_week" VARCHAR(10) NOT NULL,
  "status" "WeeklySummaryDeliveryStatus" NOT NULL,
  "sent_at" TIMESTAMPTZ,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "weekly_summary_deliveries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "weekly_summary_deliveries_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "weekly_summary_deliveries_student_id_fkey"
    FOREIGN KEY ("student_id") REFERENCES "students"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "weekly_summary_deliveries_organization_id_student_id_iso_week_key"
  ON "weekly_summary_deliveries"("organization_id", "student_id", "iso_week");

-- CreateIndex
CREATE INDEX "weekly_summary_deliveries_organization_id_iso_week_status_idx"
  ON "weekly_summary_deliveries"("organization_id", "iso_week", "status");

-- CreateIndex
CREATE INDEX "weekly_summary_deliveries_organization_id_sent_at_idx"
  ON "weekly_summary_deliveries"("organization_id", "sent_at");

-- Idempotent backfill of guardian_summaries feature flag (disabled by default)
INSERT INTO "feature_flags" ("id", "organization_id", "key", "enabled", "config", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'guardian_summaries', false, '{"daily_cap": 50}'::jsonb, NOW(), NOW()
FROM "organizations" o
ON CONFLICT ("organization_id", "key") DO NOTHING;
