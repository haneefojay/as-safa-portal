-- CreateTable
CREATE TABLE "SchoolSetting" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updatedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SchoolSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GradeBand" (
    "id" UUID NOT NULL,
    "level" "ClassLevel" NOT NULL,
    "minScore" SMALLINT NOT NULL,
    "maxScore" SMALLINT NOT NULL,
    "grade" TEXT NOT NULL,
    "remark" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "GradeBand_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolSetting_key_key" ON "SchoolSetting"("key");

-- CreateIndex
CREATE INDEX "GradeBand_level_sortOrder_idx" ON "GradeBand"("level", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "GradeBand_level_grade_key" ON "GradeBand"("level", "grade");

-- AddForeignKey
ALTER TABLE "SchoolSetting" ADD CONSTRAINT "SchoolSetting_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: Prisma cannot express CHECK constraints (it leaves them alone).
-- A band is a whole-number range inside 0..100 with min <= max (ADR-0010, Q8).
ALTER TABLE "GradeBand" ADD CONSTRAINT "GradeBand_range_check" CHECK ("minScore" >= 0 AND "maxScore" <= 100 AND "minScore" <= "maxScore");
