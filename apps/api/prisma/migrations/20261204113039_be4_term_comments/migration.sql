-- CreateTable
CREATE TABLE "TermComment" (
    "id" UUID NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "classTeacherComment" TEXT,
    "classTeacherId" UUID,
    "classTeacherCommentAt" TIMESTAMPTZ(3),
    "principalComment" TEXT,
    "principalCommentById" UUID,
    "principalCommentAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "TermComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TermComment_termId_idx" ON "TermComment"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "TermComment_enrollmentId_termId_key" ON "TermComment"("enrollmentId", "termId");

-- AddForeignKey
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_classTeacherId_fkey" FOREIGN KEY ("classTeacherId") REFERENCES "Teacher"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_principalCommentById_fkey" FOREIGN KEY ("principalCommentById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints (it leaves them alone).
-- Comments are at most 500 characters (ADR-0010).
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_classTeacherComment_length_check" CHECK (char_length("classTeacherComment") <= 500);
ALTER TABLE "TermComment" ADD CONSTRAINT "TermComment_principalComment_length_check" CHECK (char_length("principalComment") <= 500);
