-- v86 Weekly reports: one per person per week (weekStart is the Monday). The monthly report is worked out from these.
-- A new table only: nothing existing is changed.
CREATE TABLE "weekly_reports" (
    "userId" TEXT NOT NULL,
    "weekStart" DATE NOT NULL,
    "orgId" TEXT NOT NULL,
    "completed" TEXT[],
    "pending" TEXT[],
    "blocked" TEXT[],
    "waiting" TEXT[],
    "note" TEXT NOT NULL DEFAULT '',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "weekly_reports_pkey" PRIMARY KEY ("userId", "weekStart")
);
CREATE INDEX "weekly_reports_orgId_weekStart_idx" ON "weekly_reports"("orgId", "weekStart");
ALTER TABLE "weekly_reports" ADD CONSTRAINT "weekly_reports_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
