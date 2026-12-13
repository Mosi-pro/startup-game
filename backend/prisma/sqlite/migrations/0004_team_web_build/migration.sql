-- CreateTable
CREATE TABLE "job_postings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "contract" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "salaryCents" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdGameDay" INTEGER NOT NULL,
    "closesGameDay" INTEGER NOT NULL,
    "applicantsCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "job_postings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "applicants" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "postingId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "degree" TEXT NOT NULL,
    "experienceYears" INTEGER NOT NULL,
    "skill" INTEGER NOT NULL,
    "trait" TEXT NOT NULL,
    "salaryWishCents" BIGINT NOT NULL,
    "noticeDays" INTEGER NOT NULL,
    "estLow" INTEGER NOT NULL,
    "estHigh" INTEGER NOT NULL,
    "interviewed" BOOLEAN NOT NULL DEFAULT false,
    "wishKnown" BOOLEAN NOT NULL DEFAULT false,
    "notes" JSONB,
    "offerSalaryCents" BIGINT,
    "offerContract" TEXT,
    "counterCents" BIGINT,
    "offerRound" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "appliedGameDay" INTEGER NOT NULL,
    "expiresGameDay" INTEGER NOT NULL,
    "log" JSONB,
    CONSTRAINT "applicants_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "applicants_postingId_fkey" FOREIGN KEY ("postingId") REFERENCES "job_postings" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "employees" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "age" INTEGER NOT NULL,
    "role" TEXT NOT NULL,
    "contract" TEXT NOT NULL,
    "skill" INTEGER NOT NULL,
    "trait" TEXT NOT NULL,
    "salaryCents" BIGINT NOT NULL,
    "morale" INTEGER NOT NULL DEFAULT 70,
    "status" TEXT NOT NULL DEFAULT 'UPCOMING',
    "hiredGameDay" INTEGER NOT NULL,
    "startGameDay" INTEGER NOT NULL,
    "probationEndGameDay" INTEGER NOT NULL,
    "endGameDay" INTEGER,
    "leaveReason" TEXT,
    "sickUntilGameDay" INTEGER,
    "sickDaysYear" INTEGER NOT NULL DEFAULT 0,
    "lastRaiseGameDay" INTEGER,
    CONSTRAINT "employees_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "websites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "config" JSONB NOT NULL,
    "hosting" TEXT NOT NULL DEFAULT 'START',
    "domain" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "publishedGameDay" INTEGER,
    "score" INTEGER NOT NULL DEFAULT 0,
    "visitsMonth" INTEGER NOT NULL DEFAULT 0,
    "ordersMonth" INTEGER NOT NULL DEFAULT 0,
    "returnsMonth" INTEGER NOT NULL DEFAULT 0,
    "revenueMonthCents" BIGINT NOT NULL DEFAULT 0,
    "lastAbmahnungGameDay" INTEGER,
    "abmahnungen" INTEGER NOT NULL DEFAULT 0,
    "updatedGameDay" INTEGER NOT NULL,
    CONSTRAINT "websites_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "construction_projects" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "standard" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUOTING',
    "referenceCostCents" BIGINT NOT NULL,
    "contractNetCents" BIGINT NOT NULL DEFAULT 0,
    "paidNetCents" BIGINT NOT NULL DEFAULT 0,
    "paymentsDone" INTEGER NOT NULL DEFAULT 0,
    "quoteId" TEXT,
    "contractorName" TEXT,
    "contractorSeed" TEXT,
    "createdGameDay" INTEGER NOT NULL,
    "startGameDay" INTEGER,
    "plannedEndGameDay" INTEGER,
    "finishedGameDay" INTEGER,
    "acceptanceDueGameDay" INTEGER,
    "defects" JSONB,
    "minderung" BOOLEAN NOT NULL DEFAULT false,
    "afaMonthlyCents" BIGINT NOT NULL DEFAULT 0,
    "afaMonthsLeft" INTEGER NOT NULL DEFAULT 0,
    "log" JSONB,
    CONSTRAINT "construction_projects_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "construction_quotes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "contractorSeed" TEXT NOT NULL,
    "contractorName" TEXT NOT NULL,
    "stars" INTEGER NOT NULL,
    "reviews" INTEGER NOT NULL,
    "priceNetCents" BIGINT NOT NULL,
    "durationDays" INTEGER NOT NULL,
    "arrivesGameDay" INTEGER NOT NULL,
    "validUntilGameDay" INTEGER NOT NULL,
    "plan" JSONB NOT NULL,
    "warrantyYears" INTEGER NOT NULL,
    "notes" TEXT NOT NULL,
    "declined" BOOLEAN NOT NULL DEFAULT false,
    "declineReason" TEXT,
    "discountAsked" BOOLEAN NOT NULL DEFAULT false,
    "discountBp" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    CONSTRAINT "construction_quotes_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "construction_projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Neue Spalten (ohne Tabellen-Neuaufbau, damit Spielstände erhalten bleiben)
ALTER TABLE "companies" ADD COLUMN "premisesKind" TEXT NOT NULL DEFAULT 'HOMEOFFICE';
ALTER TABLE "companies" ADD COLUMN "premisesName" TEXT;
ALTER TABLE "companies" ADD COLUMN "premisesSqm" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "premisesRentCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "premisesVat" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "companies" ADD COLUMN "premisesDepositCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "premisesLocationBp" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "premisesSinceDay" INTEGER;
ALTER TABLE "companies" ADD COLUMN "capacityBonusBp" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "workplacesBonus" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "companies" ADD COLUMN "employerNumber" TEXT;
ALTER TABLE "companies" ADD COLUMN "bgRegistered" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "company_month_stats" ADD COLUMN "personnelCents" BIGINT NOT NULL DEFAULT 0;
ALTER TABLE "company_month_stats" ADD COLUMN "onlineOrders" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "company_month_stats" ADD COLUMN "onlineRevenueNetCents" BIGINT NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "job_postings_worldId_status_idx" ON "job_postings"("worldId", "status");

-- CreateIndex
CREATE INDEX "job_postings_companyId_status_idx" ON "job_postings"("companyId", "status");

-- CreateIndex
CREATE INDEX "applicants_companyId_status_idx" ON "applicants"("companyId", "status");

-- CreateIndex
CREATE INDEX "employees_companyId_status_idx" ON "employees"("companyId", "status");

-- CreateIndex
CREATE INDEX "employees_worldId_status_idx" ON "employees"("worldId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "websites_companyId_key" ON "websites"("companyId");

-- CreateIndex
CREATE INDEX "websites_worldId_published_idx" ON "websites"("worldId", "published");

-- CreateIndex
CREATE INDEX "construction_projects_worldId_status_idx" ON "construction_projects"("worldId", "status");

-- CreateIndex
CREATE INDEX "construction_projects_companyId_status_idx" ON "construction_projects"("companyId", "status");

-- CreateIndex
CREATE INDEX "construction_quotes_projectId_idx" ON "construction_quotes"("projectId");

