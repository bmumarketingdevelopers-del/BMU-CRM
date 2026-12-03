-- v76: a discussion can be deleted from Discussion info (the person who started it, the Founder or Admin).
-- Soft delete: the row and its messages stay (the Audit Log keeps who and when); deleted discussions are hidden everywhere.
ALTER TABLE "threads" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "threads" ADD COLUMN "deletedById" TEXT;
