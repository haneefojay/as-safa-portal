-- CreateTable
CREATE TABLE "Result" (
    "id" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "subjectId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "test1" SMALLINT,
    "test2" SMALLINT,
    "exam" SMALLINT,
    "test1Absent" BOOLEAN NOT NULL DEFAULT false,
    "test2Absent" BOOLEAN NOT NULL DEFAULT false,
    "examAbsent" BOOLEAN NOT NULL DEFAULT false,
    "enteredById" UUID NOT NULL,
    "updatedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "deletedAt" TIMESTAMPTZ(3),

    CONSTRAINT "Result_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Result_termId_subjectId_idx" ON "Result"("termId", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "Result_enrollmentId_subjectId_termId_key" ON "Result"("enrollmentId", "subjectId", "termId");

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_enteredById_fkey" FOREIGN KEY ("enteredById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Result" ADD CONSTRAINT "Result_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints (it leaves them alone).
-- Score limits from packages/shared/src/scoring.ts: Test 1 /20, Test 2 /20, Exam /60 (ADR-0010).
ALTER TABLE "Result" ADD CONSTRAINT "Result_test1_range_check" CHECK ("test1" BETWEEN 0 AND 20);
ALTER TABLE "Result" ADD CONSTRAINT "Result_test2_range_check" CHECK ("test2" BETWEEN 0 AND 20);
ALTER TABLE "Result" ADD CONSTRAINT "Result_exam_range_check" CHECK ("exam" BETWEEN 0 AND 60);
-- A component is never both scored and ABS (Q13).
ALTER TABLE "Result" ADD CONSTRAINT "Result_test1_absent_check" CHECK (NOT ("test1" IS NOT NULL AND "test1Absent"));
ALTER TABLE "Result" ADD CONSTRAINT "Result_test2_absent_check" CHECK (NOT ("test2" IS NOT NULL AND "test2Absent"));
ALTER TABLE "Result" ADD CONSTRAINT "Result_exam_absent_check" CHECK (NOT ("exam" IS NOT NULL AND "examAbsent"));
