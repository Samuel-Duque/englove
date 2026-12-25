-- SPEC-18 (ENG-230, decisión 161): Unidades curriculares (Unit) y vínculo Activity.unit_id

CREATE TABLE "units" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "level" "Level" NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "description" VARCHAR(300),
    "position" INTEGER NOT NULL DEFAULT 0,
    "archived_at" TIMESTAMPTZ,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "units_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "units_position_non_negative_check" CHECK ("position" >= 0)
);

ALTER TABLE "activities" ADD COLUMN "unit_id" UUID;

CREATE INDEX "units_organization_id_level_archived_at_position_idx" ON "units"("organization_id", "level", "archived_at", "position");
CREATE INDEX "units_created_by_idx" ON "units"("created_by");
CREATE INDEX "activities_organization_id_unit_id_idx" ON "activities"("organization_id", "unit_id");

ALTER TABLE "units" ADD CONSTRAINT "units_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "units" ADD CONSTRAINT "units_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "activities" ADD CONSTRAINT "activities_unit_id_fkey" FOREIGN KEY ("unit_id") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
