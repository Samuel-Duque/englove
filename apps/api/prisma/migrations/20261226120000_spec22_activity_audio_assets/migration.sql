-- SPEC-22 (Decisión 165): Apoyo multimedia de audio docente en actividades asignables
-- Tabla aditiva `activity_audio_assets` y columna nullable `speaking_details.media`

CREATE TABLE "activity_audio_assets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "activity_id" UUID,
    "key" TEXT NOT NULL,
    "converted_key" TEXT,
    "mime_type" TEXT NOT NULL,
    "duration_seconds" INTEGER,
    "size_bytes" BIGINT NOT NULL,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'pending_upload',
    "requires_transcode" BOOLEAN NOT NULL DEFAULT true,
    "transcode_attempts" INTEGER NOT NULL DEFAULT 0,
    "transcode_failed_at" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "activity_audio_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "activity_audio_assets_size_bytes_check" CHECK ("size_bytes" > 0),
    CONSTRAINT "activity_audio_assets_transcode_attempts_check" CHECK ("transcode_attempts" >= 0)
);

CREATE UNIQUE INDEX "activity_audio_assets_key_key" ON "activity_audio_assets"("key");
CREATE INDEX "activity_audio_assets_organization_id_activity_id_idx" ON "activity_audio_assets"("organization_id", "activity_id");
CREATE INDEX "activity_audio_assets_organization_id_status_created_at_idx" ON "activity_audio_assets"("organization_id", "status", "created_at");
CREATE INDEX "activity_audio_assets_uploaded_by_idx" ON "activity_audio_assets"("uploaded_by");

CREATE INDEX "activity_audio_assets_pending_transcode_idx"
  ON "activity_audio_assets"("created_at")
  WHERE "converted_key" IS NULL
    AND "status" = 'ready'
    AND "requires_transcode" = true
    AND "transcode_failed_at" IS NULL;

ALTER TABLE "activity_audio_assets"
  ADD CONSTRAINT "activity_audio_assets_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "activity_audio_assets"
  ADD CONSTRAINT "activity_audio_assets_uploaded_by_fkey"
  FOREIGN KEY ("uploaded_by") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "activity_audio_assets"
  ADD CONSTRAINT "activity_audio_assets_activity_id_fkey"
  FOREIGN KEY ("activity_id") REFERENCES "activities"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "speaking_details" ADD COLUMN "media" JSONB;
