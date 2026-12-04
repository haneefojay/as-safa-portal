-- CreateEnum
CREATE TYPE "PublicationStatus" AS ENUM ('UNPUBLISHED', 'PUBLISHED');

-- CreateTable
CREATE TABLE "ResultPublication" (
    "id" UUID NOT NULL,
    "classId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "status" "PublicationStatus" NOT NULL DEFAULT 'UNPUBLISHED',
    "version" INTEGER NOT NULL DEFAULT 0,
    "publishedById" UUID,
    "publishedAt" TIMESTAMPTZ(3),
    "unpublishedById" UUID,
    "unpublishedAt" TIMESTAMPTZ(3),
    "unpublishReason" TEXT,
    "forced" BOOLEAN NOT NULL DEFAULT false,
    "forceReason" TEXT,
    "editableUntil" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ResultPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReportCardSnapshot" (
    "id" UUID NOT NULL,
    "publicationId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "enrollmentId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReportCardSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ResultPublication_termId_idx" ON "ResultPublication"("termId");

-- CreateIndex
CREATE UNIQUE INDEX "ResultPublication_classId_termId_key" ON "ResultPublication"("classId", "termId");

-- CreateIndex
CREATE INDEX "ReportCardSnapshot_enrollmentId_termId_idx" ON "ReportCardSnapshot"("enrollmentId", "termId");

-- CreateIndex
CREATE UNIQUE INDEX "ReportCardSnapshot_publicationId_version_enrollmentId_key" ON "ReportCardSnapshot"("publicationId", "version", "enrollmentId");

-- AddForeignKey
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_classId_fkey" FOREIGN KEY ("classId") REFERENCES "SchoolClass"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_publishedById_fkey" FOREIGN KEY ("publishedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_unpublishedById_fkey" FOREIGN KEY ("unpublishedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCardSnapshot" ADD CONSTRAINT "ReportCardSnapshot_publicationId_fkey" FOREIGN KEY ("publicationId") REFERENCES "ResultPublication"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCardSnapshot" ADD CONSTRAINT "ReportCardSnapshot_enrollmentId_fkey" FOREIGN KEY ("enrollmentId") REFERENCES "Enrollment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportCardSnapshot" ADD CONSTRAINT "ReportCardSnapshot_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written constraints (ADR-0010).
-- The version only goes up from 0 (0 = never published, e.g. an edit window row).
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_version_check" CHECK ("version" >= 0);
-- A published row always says who published it and when.
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_published_check" CHECK ("status" <> 'PUBLISHED' OR ("publishedAt" IS NOT NULL AND "publishedById" IS NOT NULL AND "version" >= 1));
-- A forced publish always records its reason.
ALTER TABLE "ResultPublication" ADD CONSTRAINT "ResultPublication_force_reason_check" CHECK (NOT "forced" OR "forceReason" IS NOT NULL);
-- Snapshots belong to a real publish.
ALTER TABLE "ReportCardSnapshot" ADD CONSTRAINT "ReportCardSnapshot_version_check" CHECK ("version" >= 1);
