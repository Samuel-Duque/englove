ALTER TABLE "speaking_details"
  ADD COLUMN "rubric" TEXT,
  ADD COLUMN "show_rubric_to_student" BOOLEAN NOT NULL DEFAULT false;
