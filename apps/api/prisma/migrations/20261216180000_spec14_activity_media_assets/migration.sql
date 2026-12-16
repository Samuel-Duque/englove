-- CreateTable
CREATE TABLE "activity_media_assets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "activity_id" UUID,
    "key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" BIGINT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "status" "MediaAssetStatus" NOT NULL DEFAULT 'pending_upload',
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "activity_media_assets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "activity_media_assets_key_key" ON "activity_media_assets"("key");

-- CreateIndex
CREATE INDEX "activity_media_assets_organization_id_activity_id_idx" ON "activity_media_assets"("organization_id", "activity_id");

-- CreateIndex
CREATE INDEX "activity_media_assets_organization_id_status_created_at_idx" ON "activity_media_assets"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "activity_media_assets_uploaded_by_idx" ON "activity_media_assets"("uploaded_by");

-- AddForeignKey
ALTER TABLE "activity_media_assets" ADD CONSTRAINT "activity_media_assets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_media_assets" ADD CONSTRAINT "activity_media_assets_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activity_media_assets" ADD CONSTRAINT "activity_media_assets_activity_id_fkey" FOREIGN KEY ("activity_id") REFERENCES "activities"("id") ON DELETE SET NULL ON UPDATE CASCADE;
