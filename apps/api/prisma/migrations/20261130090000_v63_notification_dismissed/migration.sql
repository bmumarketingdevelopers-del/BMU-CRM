-- v63: notifications can be cleared from the bell (✕, swipe, or "Mark all read"). They are kept, only no longer listed.
-- Undo: ALTER TABLE "notifications" DROP COLUMN "dismissedAt";
ALTER TABLE "notifications" ADD COLUMN "dismissedAt" TIMESTAMP(3);
