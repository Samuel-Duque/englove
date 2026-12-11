-- B3-04 (PERF-DB-01): Índices faltantes en tablas de tenant y FKs ON DELETE RESTRICT,
-- y eliminación de índice redundante sobre attempts.previous_attempt_id (@unique).
DROP INDEX IF EXISTS "attempts_previous_attempt_id_idx";

CREATE INDEX "groups_organization_id_archived_at_idx" ON "groups"("organization_id", "archived_at");

CREATE INDEX "group_memberships_organization_id_student_id_idx" ON "group_memberships"("organization_id", "student_id");

CREATE INDEX "group_memberships_student_id_idx" ON "group_memberships"("student_id");

CREATE INDEX "activities_parent_id_idx" ON "activities"("parent_id");

CREATE INDEX "activities_created_by_idx" ON "activities"("created_by");

CREATE INDEX "assignments_organization_id_cancelled_at_due_at_idx" ON "assignments"("organization_id", "cancelled_at", "due_at");

CREATE INDEX "reviews_reviewer_id_idx" ON "reviews"("reviewer_id");

CREATE INDEX "badge_awards_badge_rule_id_idx" ON "badge_awards"("badge_rule_id");

CREATE INDEX "external_resources_organization_id_position_idx" ON "external_resources"("organization_id", "position");
