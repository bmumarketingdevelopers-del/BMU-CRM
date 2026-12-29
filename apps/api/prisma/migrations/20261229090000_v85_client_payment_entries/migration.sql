-- v85 Clients timeline: payments received or due, entered by hand for a client with no invoice behind them.
-- A new table only: nothing existing is changed.
CREATE TABLE "client_payment_entries" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "clientOrgId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "method" TEXT,
    "ref" TEXT,
    "note" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    CONSTRAINT "client_payment_entries_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "client_payment_entries_orgId_clientOrgId_idx" ON "client_payment_entries"("orgId", "clientOrgId");
