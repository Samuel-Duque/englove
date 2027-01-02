-- CreateTable (SPEC-19 RF-2, decisión 162)
CREATE TABLE "review_audio_assets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "review_id" UUID,
    "attempt_id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "converted_key" TEXT,
    "mime_type" TEXT NOT NULL,
    "duration_seconds" INTEGER,
    "size_bytes" BIGINT NOT NULL,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'pending_upload',
    "transcode_attempts" INTEGER NOT NULL DEFAULT 0,
    "transcode_failed_at" TIMESTAMPTZ,
    "retention_until" TIMESTAMPTZ,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "review_audio_assets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "review_audio_assets_size_bytes_check" CHECK ("size_bytes" > 0),
    CONSTRAINT "review_audio_assets_transcode_attempts_check" CHECK ("transcode_attempts" >= 0)
);

-- CreateIndex
CREATE UNIQUE INDEX "review_audio_assets_review_id_key" ON "review_audio_assets"("review_id");

-- CreateIndex
CREATE UNIQUE INDEX "review_audio_assets_key_key" ON "review_audio_assets"("key");

-- CreateIndex
CREATE INDEX "review_audio_assets_organization_id_attempt_id_idx" ON "review_audio_assets"("organization_id", "attempt_id");

-- CreateIndex
CREATE INDEX "review_audio_assets_status_created_at_idx" ON "review_audio_assets"("status", "created_at");

-- CreateIndex
CREATE INDEX "review_audio_assets_retention_until_idx" ON "review_audio_assets"("retention_until");

-- CreateIndex
CREATE INDEX "review_audio_assets_uploaded_by_idx" ON "review_audio_assets"("uploaded_by");

-- CreateIndex (partial index for startup transcode recovery)
CREATE INDEX "review_audio_assets_pending_transcode_idx"
  ON "review_audio_assets"("status")
  WHERE "converted_key" IS NULL AND "status" = 'ready' AND "transcode_failed_at" IS NULL;

-- AddForeignKey
ALTER TABLE "review_audio_assets" ADD CONSTRAINT "review_audio_assets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_audio_assets" ADD CONSTRAINT "review_audio_assets_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_audio_assets" ADD CONSTRAINT "review_audio_assets_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "attempts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_audio_assets" ADD CONSTRAINT "review_audio_assets_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
