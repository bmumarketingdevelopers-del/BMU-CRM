-- v87 Weekly reports: proof of work (uploaded files and links) on a weekly report.
-- Two new columns with empty defaults: existing reports are unchanged.
ALTER TABLE "weekly_reports" ADD COLUMN "fileIds" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "weekly_reports" ADD COLUMN "links" TEXT[] DEFAULT ARRAY[]::TEXT[];
