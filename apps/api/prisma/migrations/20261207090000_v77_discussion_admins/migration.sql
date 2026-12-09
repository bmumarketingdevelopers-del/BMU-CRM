-- v77: group admins in a discussion (like WhatsApp). Admins can change the title and the people, make other admins
-- and delete the discussion. The person who started it is always an admin (not stored here).
ALTER TABLE "threads" ADD COLUMN "adminIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
