-- v62: discussion messages can be edited by their author ("Edited" label); the earlier text is kept in the Audit Log.
-- Undo: ALTER TABLE "messages" DROP COLUMN "editedAt";
ALTER TABLE "messages" ADD COLUMN "editedAt" TIMESTAMP(3);
