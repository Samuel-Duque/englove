-- Audit 2026-12-27: index for ActivityAudioService startup recovery query (status = ready ORDER BY created_at ASC)
CREATE INDEX IF NOT EXISTS "activity_audio_assets_status_created_at_idx" ON "activity_audio_assets"("status", "created_at");
