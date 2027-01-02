-- SPEC-24 (Etapa 25, Decisión 167): Enum SkillTag, Activity.skill_tags y portafolio longitudinal de voz en MediaAsset

CREATE TYPE "SkillTag" AS ENUM ('listening', 'speaking', 'reading', 'writing', 'vocabulary', 'grammar');

ALTER TABLE "activities"
    ADD COLUMN "skill_tags" "SkillTag"[] NOT NULL DEFAULT ARRAY[]::"SkillTag"[];

ALTER TABLE "media_assets"
    ADD COLUMN "is_portfolio_highlight" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "portfolio_pinned_at" TIMESTAMPTZ,
    ADD COLUMN "portfolio_note" VARCHAR(300);

CREATE INDEX "media_assets_organization_id_student_id_is_portfolio_highlight_idx"
    ON "media_assets"("organization_id", "student_id", "is_portfolio_highlight");
