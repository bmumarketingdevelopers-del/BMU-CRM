-- v89 Common content calendar: whether planned content was posted, and the day it was first planned for when postponed.
-- New empty columns only: existing plans keep their day and count as not posted yet.
ALTER TABLE "content_plan_items" ADD COLUMN "postedAt" TIMESTAMP(3);
ALTER TABLE "content_plan_items" ADD COLUMN "postedById" TEXT;
ALTER TABLE "content_plan_items" ADD COLUMN "originalDay" DATE;
CREATE INDEX "content_plan_items_orgId_day_idx" ON "content_plan_items"("orgId", "day");
