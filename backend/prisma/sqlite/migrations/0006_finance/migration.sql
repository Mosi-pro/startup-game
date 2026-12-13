-- CreateTable
CREATE TABLE "grants" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "program" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPLIED',
    "measure" TEXT,
    "plannedCents" BIGINT NOT NULL DEFAULT 0,
    "spentCents" BIGINT NOT NULL DEFAULT 0,
    "grantCents" BIGINT NOT NULL DEFAULT 0,
    "paidCents" BIGINT NOT NULL DEFAULT 0,
    "reclaimedCents" BIGINT NOT NULL DEFAULT 0,
    "planProfitCents" BIGINT NOT NULL DEFAULT 0,
    "appliedGameDay" INTEGER NOT NULL,
    "decisionGameDay" INTEGER,
    "deadlineGameDay" INTEGER,
    "implementedGameDay" INTEGER,
    "proofGameDay" INTEGER,
    "paidMonths" INTEGER NOT NULL DEFAULT 0,
    "bindingUntilDay" INTEGER,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "grants_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "insolvency_cases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PRELIMINARY',
    "filedBy" TEXT NOT NULL,
    "filedGameDay" INTEGER NOT NULL,
    "administrator" TEXT NOT NULL,
    "reportGameDay" INTEGER NOT NULL,
    "openedGameDay" INTEGER,
    "planDeadlineGameDay" INTEGER,
    "voteGameDay" INTEGER,
    "closedGameDay" INTEGER,
    "debtsCents" BIGINT NOT NULL DEFAULT 0,
    "massCents" BIGINT NOT NULL DEFAULT 0,
    "costsCents" BIGINT NOT NULL DEFAULT 0,
    "quotaBp" INTEGER NOT NULL DEFAULT 0,
    "planContributionCents" BIGINT NOT NULL DEFAULT 0,
    "planQuotaBp" INTEGER NOT NULL DEFAULT 0,
    "delayedDays" INTEGER NOT NULL DEFAULT 0,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "insolvency_cases_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Spalten ergänzen statt Tabellen neu anzulegen (Spielstände bleiben erhalten)
ALTER TABLE "companies" ADD COLUMN "illiquidSinceDay" INTEGER;
ALTER TABLE "companies" ADD COLUMN "insolvencyNotice" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "founder_savings" ADD COLUMN "schufaNegative" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "loans" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'BANK';
ALTER TABLE "loans" ADD COLUMN "purpose" TEXT NOT NULL DEFAULT 'INVESTITION';
ALTER TABLE "loans" ADD COLUMN "requestedCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "graceMonths" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "planProfitCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "collateralCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "personalGuarantee" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "loans" ADD COLUMN "requestedGameDay" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "interviewGameDay" INTEGER;
ALTER TABLE "loans" ADD COLUMN "decisionGameDay" INTEGER;
ALTER TABLE "loans" ADD COLUMN "offerValidUntil" INTEGER;
ALTER TABLE "loans" ADD COLUMN "paidMonths" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "arrearsCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "missedPayments" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "loans" ADD COLUMN "terminatedGameDay" INTEGER;
ALTER TABLE "loans" ADD COLUMN "score" INTEGER;
ALTER TABLE "loans" ADD COLUMN "rating" TEXT;
ALTER TABLE "loans" ADD COLUMN "reasons" JSONB;
ALTER TABLE "loans" ADD COLUMN "answers" JSONB;
ALTER TABLE "loans" ADD COLUMN "rejectReason" TEXT;
CREATE INDEX "loans_companyId_status_idx" ON "loans"("companyId", "status");


-- CreateIndex
CREATE INDEX "grants_worldId_status_idx" ON "grants"("worldId", "status");

-- CreateIndex
CREATE INDEX "grants_companyId_idx" ON "grants"("companyId");

-- CreateIndex
CREATE INDEX "insolvency_cases_worldId_status_idx" ON "insolvency_cases"("worldId", "status");

-- CreateIndex
CREATE INDEX "insolvency_cases_companyId_idx" ON "insolvency_cases"("companyId");

