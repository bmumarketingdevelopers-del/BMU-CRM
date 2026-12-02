-- v75: a task can name its client directly (day-plan tasks pick the client from the list; no project needed).
ALTER TABLE "tasks" ADD COLUMN "clientOrgId" TEXT;

CREATE INDEX "tasks_clientOrgId_idx" ON "tasks"("clientOrgId");

ALTER TABLE "tasks" ADD CONSTRAINT "tasks_clientOrgId_fkey" FOREIGN KEY ("clientOrgId") REFERENCES "client_orgs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
