-- v88 Content calendar per client: planned content by day (typed in or imported from Excel).
-- A new table only: nothing existing is changed.
CREATE TABLE "content_plan_items" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "clientOrgId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT,
    "channel" TEXT,
    "caption" TEXT,
    "imported" BOOLEAN NOT NULL DEFAULT false,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "content_plan_items_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "content_plan_items_clientOrgId_day_idx" ON "content_plan_items"("clientOrgId", "day");
