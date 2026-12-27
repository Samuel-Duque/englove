-- SPEC-23 (Etapa 24, Decisión 166): Tipo de actividad Listening dedicado

ALTER TYPE "ActivityType" ADD VALUE IF NOT EXISTS 'listening';

CREATE TABLE "listening_details" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "activity_id" UUID NOT NULL,
    "config" JSONB NOT NULL,
    "answer_key" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "listening_details_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "listening_details_activity_id_key" ON "listening_details"("activity_id");
CREATE INDEX "listening_details_organization_id_activity_id_idx" ON "listening_details"("organization_id", "activity_id");

ALTER TABLE "listening_details"
    ADD CONSTRAINT "listening_details_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "listening_details"
    ADD CONSTRAINT "listening_details_activity_id_fkey"
    FOREIGN KEY ("activity_id") REFERENCES "activities"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
