-- v70: a quotation is finalized before its clean PDF can be downloaded (drafts carry a DRAFT mark). Sent ones count as
-- finalized. Undo: ALTER TABLE "quotations" DROP COLUMN "finalizedAt";
ALTER TABLE "quotations" ADD COLUMN "finalizedAt" TIMESTAMP(3);
UPDATE "quotations" SET "finalizedAt" = COALESCE("sentAt", "createdAt") WHERE "status" <> 'draft';
