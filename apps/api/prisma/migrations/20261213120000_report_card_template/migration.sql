-- AlterTable
ALTER TABLE "Teacher" ADD COLUMN     "signatureKey" TEXT,
ADD COLUMN     "signatureUpdatedAt" TIMESTAMPTZ(3);
-- AlterTable
ALTER TABLE "Term" ADD COLUMN     "daysOpened" INTEGER;
-- AlterTable
ALTER TABLE "TermComment" ADD COLUMN     "attentiveness" INTEGER,
ADD COLUMN     "conductAt" TIMESTAMPTZ(3),
ADD COLUMN     "conductById" UUID,
ADD COLUMN     "cooperation" INTEGER,
ADD COLUMN     "daysPresent" INTEGER,
ADD COLUMN     "honesty" INTEGER,
ADD COLUMN     "leadership" INTEGER,
ADD COLUMN     "neatness" INTEGER,
ADD COLUMN     "punctuality" INTEGER;
-- AddForeignKey
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_conductById_fkey" FOREIGN KEY ("conductById") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The school's report card template (13 Dec 2026): ranges as CHECK constraints.
ALTER TABLE "Term" ADD CONSTRAINT "Term_daysOpened_check" CHECK ("daysOpened" BETWEEN 1 AND 366);
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_daysPresent_check" CHECK ("daysPresent" BETWEEN 0 AND 366);
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_traits_check" CHECK (
  ("punctuality" IS NULL OR "punctuality" BETWEEN 1 AND 10) AND
  ("neatness" IS NULL OR "neatness" BETWEEN 1 AND 10) AND
  ("honesty" IS NULL OR "honesty" BETWEEN 1 AND 10) AND
  ("cooperation" IS NULL OR "cooperation" BETWEEN 1 AND 10) AND
  ("attentiveness" IS NULL OR "attentiveness" BETWEEN 1 AND 10) AND
  ("leadership" IS NULL OR "leadership" BETWEEN 1 AND 10)
);

-- One head of school for the whole school: the head teacher's remark is always shown (Q9).
DELETE FROM "SchoolSetting" WHERE "key" = 'reportCard.showPrincipalComment';
