-- CreateTable
CREATE TABLE "customer_deals" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "customerKind" TEXT NOT NULL,
    "customerName" TEXT NOT NULL,
    "contactName" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "rating" TEXT NOT NULL,
    "creditChecked" BOOLEAN NOT NULL DEFAULT false,
    "budgetUnitCents" BIGINT NOT NULL,
    "customerOfferUnitCents" BIGINT NOT NULL,
    "wantedPaymentDays" INTEGER NOT NULL,
    "maxDeliveryDays" INTEGER NOT NULL,
    "patience" INTEGER NOT NULL,
    "mood" INTEGER NOT NULL DEFAULT 100,
    "round" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "agreedUnitCents" BIGINT,
    "agreedPaymentDays" INTEGER,
    "agreedDeliveryDays" INTEGER,
    "deliveredUnits" INTEGER NOT NULL DEFAULT 0,
    "createdGameDay" INTEGER NOT NULL,
    "expiresGameDay" INTEGER NOT NULL,
    "startedGameDay" INTEGER,
    "deliveryDueGameDay" INTEGER,
    "invoicedGameDay" INTEGER,
    "paymentDueGameDay" INTEGER,
    "payGameDay" INTEGER,
    "paidGameDay" INTEGER,
    "invoiceNetCents" BIGINT,
    "invoiceVatCents" BIGINT,
    "penaltyCents" BIGINT NOT NULL DEFAULT 0,
    "log" JSONB NOT NULL,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "customer_deals_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "customer_deals_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tv_pitches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'APPLIED',
    "appliedGameDay" INTEGER NOT NULL,
    "decisionGameDay" INTEGER NOT NULL,
    "recordingGameDay" INTEGER,
    "broadcastGameDay" INTEGER,
    "broadcastDone" BOOLEAN NOT NULL DEFAULT false,
    "ddEndGameDay" INTEGER,
    "askCents" BIGINT,
    "askStakeBp" INTEGER,
    "metrics" JSONB,
    "questions" JSONB,
    "offers" JSONB,
    "hype" INTEGER NOT NULL DEFAULT 0,
    "dealInvestorKey" TEXT,
    "dealAmountCents" BIGINT,
    "dealStakeBp" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "tv_pitches_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tv_pitches_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable (ADD COLUMN statt Tabellen-Neuaufbau: bestehende Spielstände bleiben unberührt)
ALTER TABLE "companies" ADD COLUMN "demandBoostBp" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "demandBoostStartDay" INTEGER;
ALTER TABLE "companies" ADD COLUMN "demandBoostDays" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "investorDemandBp" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "customer_deals_companyId_status_idx" ON "customer_deals"("companyId", "status");

-- CreateIndex
CREATE INDEX "customer_deals_worldId_status_idx" ON "customer_deals"("worldId", "status");

-- CreateIndex
CREATE INDEX "tv_pitches_companyId_status_idx" ON "tv_pitches"("companyId", "status");

-- CreateIndex
CREATE INDEX "tv_pitches_worldId_status_idx" ON "tv_pitches"("worldId", "status");

