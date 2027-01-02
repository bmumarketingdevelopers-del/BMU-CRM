-- v90 Alert for planned content not marked posted: when the team was told. A new empty column only.
ALTER TABLE "content_plan_items" ADD COLUMN "missedNotifiedAt" TIMESTAMP(3);
