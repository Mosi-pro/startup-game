-- CreateTable
CREATE TABLE "insurances" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "deductibleCents" BIGINT NOT NULL DEFAULT 0,
    "sumInsuredCents" BIGINT NOT NULL DEFAULT 0,
    "premiumCents" BIGINT NOT NULL DEFAULT 0,
    "claims" INTEGER NOT NULL DEFAULT 0,
    "missedPayments" INTEGER NOT NULL DEFAULT 0,
    "startedGameDay" INTEGER NOT NULL,
    "endGameDay" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "insurances_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "business_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdGameDay" INTEGER NOT NULL,
    "deadlineGameDay" INTEGER NOT NULL,
    "choice" TEXT,
    "decidedGameDay" INTEGER,
    "damageCents" BIGINT NOT NULL DEFAULT 0,
    "costCents" BIGINT NOT NULL DEFAULT 0,
    "followUpGameDay" INTEGER,
    "claimKind" TEXT,
    "claimPayoutCents" BIGINT NOT NULL DEFAULT 0,
    "data" JSONB,
    "outcome" TEXT,
    CONSTRAINT "business_events_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Spalten ergänzen statt Tabellen neu anzulegen (Spielstände bleiben erhalten)
ALTER TABLE "companies" ADD COLUMN "disruptionBp" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "disruptionUntilDay" INTEGER;
ALTER TABLE "companies" ADD COLUMN "insurancesInit" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN "advisorKey" TEXT;
ALTER TABLE "companies" ADD COLUMN "advisorPackage" TEXT;
ALTER TABLE "companies" ADD COLUMN "advisorSinceDay" INTEGER;
ALTER TABLE "companies" ADD COLUMN "advisorEndDay" INTEGER;


-- CreateIndex
CREATE INDEX "insurances_companyId_status_idx" ON "insurances"("companyId", "status");

-- CreateIndex
CREATE INDEX "business_events_companyId_status_idx" ON "business_events"("companyId", "status");

-- CreateIndex
CREATE INDEX "business_events_worldId_status_idx" ON "business_events"("worldId", "status");

