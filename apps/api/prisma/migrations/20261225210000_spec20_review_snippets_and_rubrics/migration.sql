-- CreateEnum (SPEC-20 RF-2, decisión 163)
CREATE TYPE "FeedbackSnippetCategory" AS ENUM ('encouragement', 'pronunciation', 'grammar', 'vocabulary', 'general');

-- CreateTable
CREATE TABLE "feedback_snippets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "category" "FeedbackSnippetCategory" NOT NULL,
    "text" VARCHAR(300) NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "feedback_snippets_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "feedback_snippets_position_check" CHECK ("position" >= 0)
);

-- CreateIndex
CREATE INDEX "feedback_snippets_organization_id_position_idx" ON "feedback_snippets"("organization_id", "position");

-- CreateIndex
CREATE INDEX "feedback_snippets_created_by_idx" ON "feedback_snippets"("created_by");

-- AddForeignKey
ALTER TABLE "feedback_snippets" ADD CONSTRAINT "feedback_snippets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "feedback_snippets" ADD CONSTRAINT "feedback_snippets_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable (additive nullable columns for clickable structured rubric, SPEC-20 RF-2)
ALTER TABLE "speaking_details" ADD COLUMN "structured_rubric" JSONB;
ALTER TABLE "reviews" ADD COLUMN "rubric_selections" JSONB;
