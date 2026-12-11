-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PLAYER',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastLoginAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "refreshTokenHash" TEXT NOT NULL,
    "clientType" TEXT NOT NULL DEFAULT 'WEB',
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "lastUsedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "worldId" TEXT,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "ipAddress" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "audit_logs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "audit_logs_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "server_settings" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" JSONB NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "worlds" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "visibility" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "maxPlayers" INTEGER NOT NULL DEFAULT 50,
    "ownerId" TEXT NOT NULL,
    "settings" JSONB,
    "gameStartDate" DATETIME NOT NULL,
    "currentGameDay" INTEGER NOT NULL DEFAULT 0,
    "dayProgressMs" INTEGER NOT NULL DEFAULT 0,
    "msPerGameDay" INTEGER NOT NULL DEFAULT 600000,
    "lastTickAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "clockVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "worlds_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "world_members" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'PLAYER',
    "foundingPath" TEXT,
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "world_members_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "world_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "world_invites" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "createdById" TEXT NOT NULL,
    "maxUses" INTEGER NOT NULL DEFAULT 10,
    "uses" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" DATETIME NOT NULL,
    "revokedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "world_invites_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "world_invites_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "world_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "gameDay" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "data" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "world_events_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "industries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "grossMarginBp" INTEGER NOT NULL,
    "capitalIntensity" INTEGER NOT NULL,
    "regulation" INTEGER NOT NULL,
    "marketGrowthBp" INTEGER NOT NULL,
    "avgMonthlyWageCents" BIGINT NOT NULL
);

-- CreateTable
CREATE TABLE "regions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "country" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "cities" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "regionId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "population" INTEGER NOT NULL,
    "purchasingPower" INTEGER NOT NULL DEFAULT 100,
    "rentIndex" INTEGER NOT NULL DEFAULT 100,
    "wageIndex" INTEGER NOT NULL DEFAULT 100,
    "tradeTaxRate" INTEGER NOT NULL DEFAULT 400,
    "tradeRegFeeCents" INTEGER NOT NULL DEFAULT 3000,
    CONSTRAINT "cities_regionId_fkey" FOREIGN KEY ("regionId") REFERENCES "regions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "world_city_states" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "economyIndex" INTEGER NOT NULL DEFAULT 100,
    "demandIndex" INTEGER NOT NULL DEFAULT 100,
    "unemploymentBp" INTEGER NOT NULL DEFAULT 550,
    CONSTRAINT "world_city_states_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "world_city_states_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "world_properties" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "cityId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sizeSqm" INTEGER NOT NULL,
    "monthlyRentCents" BIGINT NOT NULL,
    "purchasePriceCents" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'AVAILABLE',
    "tenantCompanyId" TEXT,
    "leaseStartGameDay" INTEGER,
    CONSTRAINT "world_properties_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "world_properties_cityId_fkey" FOREIGN KEY ("cityId") REFERENCES "cities" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "world_properties_tenantCompanyId_fkey" FOREIGN KEY ("tenantCompanyId") REFERENCES "companies" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "companies" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalForm" TEXT NOT NULL,
    "industryId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PLANNING',
    "foundingPath" TEXT NOT NULL,
    "headquartersCityId" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "isNpc" BOOLEAN NOT NULL DEFAULT false,
    "totalShares" INTEGER NOT NULL DEFAULT 10000,
    "shareCapitalCents" BIGINT NOT NULL DEFAULT 0,
    "foundedGameDay" INTEGER,
    "createdById" TEXT,
    "ownerMemberId" TEXT,
    "bankBalanceCents" BIGINT NOT NULL DEFAULT 0,
    "priceCents" BIGINT NOT NULL DEFAULT 0,
    "marketingMonthlyCents" BIGINT NOT NULL DEFAULT 0,
    "reputation" INTEGER NOT NULL DEFAULT 250,
    "operatingSinceDay" INTEGER,
    "kleinunternehmer" BOOLEAN NOT NULL DEFAULT false,
    "vatPeriod" TEXT NOT NULL DEFAULT 'NONE',
    "taxNumber" TEXT,
    "registerNumber" TEXT,
    "autoDebit" BOOLEAN NOT NULL DEFAULT true,
    "expectedProfitCents" BIGINT NOT NULL DEFAULT 0,
    "lossCarryForwardCents" BIGINT NOT NULL DEFAULT 0,
    "tradeLossCarryForwardCents" BIGINT NOT NULL DEFAULT 0,
    "prepayIncomeQuarterCents" BIGINT NOT NULL DEFAULT 0,
    "prepayTradeQuarterCents" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "companies_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "companies_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "industries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "companies_headquartersCityId_fkey" FOREIGN KEY ("headquartersCityId") REFERENCES "cities" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "companies_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "companies_ownerMemberId_fkey" FOREIGN KEY ("ownerMemberId") REFERENCES "world_members" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "company_members" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "joinedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "company_members_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "company_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "shareholdings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "holderType" TEXT NOT NULL,
    "userId" TEXT,
    "investorId" TEXT,
    "holderCompanyId" TEXT,
    "shares" INTEGER NOT NULL,
    "rights" JSONB,
    "acquiredGameDay" INTEGER NOT NULL,
    CONSTRAINT "shareholdings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "shareholdings_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "shareholdings_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "shareholdings_holderCompanyId_fkey" FOREIGN KEY ("holderCompanyId") REFERENCES "companies" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "ownerType" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "companyId" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "balanceCents" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "ledger_accounts_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ledger_accounts_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT,
    "gameDay" INTEGER NOT NULL,
    "description" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_entries_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "journal_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entryId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "debitCents" BIGINT NOT NULL DEFAULT 0,
    "creditCents" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "journal_lines_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "journal_entries" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "journal_lines_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "ledger_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "lenderName" TEXT NOT NULL,
    "principalCents" BIGINT NOT NULL,
    "outstandingCents" BIGINT NOT NULL,
    "interestRateBp" INTEGER NOT NULL,
    "termMonths" INTEGER NOT NULL,
    "monthlyPaymentCents" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REQUESTED',
    "startGameDay" INTEGER,
    CONSTRAINT "loans_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "loans_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "family_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "familyName" TEXT NOT NULL,
    "wealthLevel" TEXT NOT NULL,
    "willingness" INTEGER NOT NULL,
    "relationship" INTEGER NOT NULL DEFAULT 70,
    "conditions" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "family_profiles_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "family_budgets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "familyProfileId" TEXT NOT NULL,
    "totalBudgetCents" BIGINT NOT NULL,
    "availableCents" BIGINT NOT NULL,
    "monthlySupportCapacityCents" BIGINT NOT NULL,
    "requestsPerYear" INTEGER NOT NULL DEFAULT 2,
    "requestsUsedThisYear" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "family_budgets_familyProfileId_fkey" FOREIGN KEY ("familyProfileId") REFERENCES "family_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "family_support_offers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "familyProfileId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL DEFAULT 0,
    "monthlyAmountCents" BIGINT NOT NULL DEFAULT 0,
    "months" INTEGER NOT NULL DEFAULT 0,
    "interestRateBp" INTEGER NOT NULL DEFAULT 0,
    "conditions" JSONB,
    "reason" TEXT,
    "status" TEXT NOT NULL DEFAULT 'OFFERED',
    "createdGameDay" INTEGER NOT NULL,
    "decidedGameDay" INTEGER,
    CONSTRAINT "family_support_offers_familyProfileId_fkey" FOREIGN KEY ("familyProfileId") REFERENCES "family_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "family_loans" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "offerId" TEXT NOT NULL,
    "principalCents" BIGINT NOT NULL,
    "outstandingCents" BIGINT NOT NULL,
    "interestRateBp" INTEGER NOT NULL,
    "monthlyRepaymentCents" BIGINT NOT NULL,
    "graceMonths" INTEGER NOT NULL DEFAULT 0,
    "startGameDay" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    CONSTRAINT "family_loans_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "family_support_offers" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "family_support_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "familyProfileId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL DEFAULT 0,
    "gameDay" INTEGER NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "family_support_history_familyProfileId_fkey" FOREIGN KEY ("familyProfileId") REFERENCES "family_profiles" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "founder_savings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "initialCents" BIGINT NOT NULL,
    "balanceCents" BIGINT NOT NULL,
    "monthlyLivingCostCents" BIGINT NOT NULL DEFAULT 110000,
    "healthInsuranceBaseCents" BIGINT NOT NULL DEFAULT 124833,
    CONSTRAINT "founder_savings_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "side_jobs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "employer" TEXT NOT NULL,
    "hoursPerWeek" INTEGER NOT NULL,
    "hourlyWageCents" BIGINT NOT NULL,
    "startGameDay" INTEGER NOT NULL,
    "endGameDay" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    CONSTRAINT "side_jobs_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "freelance_projects" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "industryId" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "clientName" TEXT NOT NULL,
    "budgetCents" BIGINT NOT NULL,
    "effortDays" INTEGER NOT NULL,
    "requiredSkill" INTEGER NOT NULL DEFAULT 1,
    "expiresGameDay" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    CONSTRAINT "freelance_projects_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "freelance_projects_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "industries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "freelance_orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "projectId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "agreedPriceCents" BIGINT NOT NULL,
    "startGameDay" INTEGER NOT NULL,
    "dueGameDay" INTEGER NOT NULL,
    "quality" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    CONSTRAINT "freelance_orders_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "freelance_projects" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "freelance_orders_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "founder_income" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "memberId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "gameDay" INTEGER NOT NULL,
    "referenceId" TEXT,
    "note" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    CONSTRAINT "founder_income_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "business_documents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT,
    "ownerId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currentVersion" INTEGER NOT NULL DEFAULT 1,
    "qualityScore" INTEGER,
    "scoreDetails" JSONB,
    "templateId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "business_documents_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "business_documents_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "business_documents_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "business_documents_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "document_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "content" JSONB NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_versions_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "business_documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_versions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "industryId" TEXT,
    "content" JSONB NOT NULL,
    CONSTRAINT "document_templates_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "industries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "document_exports" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "documentId" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'PDF',
    "filePath" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "document_exports_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "business_documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "document_exports_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "document_versions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "showName" TEXT NOT NULL,
    "applicationDeadlineGameDay" INTEGER NOT NULL,
    "eventGameDay" INTEGER NOT NULL,
    "maxSlots" INTEGER NOT NULL DEFAULT 8,
    "status" TEXT NOT NULL DEFAULT 'APPLICATIONS_OPEN',
    CONSTRAINT "pitch_events_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_event_jury" (
    "eventId" TEXT NOT NULL,
    "investorId" TEXT NOT NULL,

    PRIMARY KEY ("eventId", "investorId"),
    CONSTRAINT "pitch_event_jury_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "pitch_events" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_event_jury_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_applications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "problem" TEXT NOT NULL,
    "solution" TEXT NOT NULL,
    "targetGroup" TEXT NOT NULL,
    "marketPotential" TEXT NOT NULL,
    "marketSizeCents" BIGINT NOT NULL DEFAULT 0,
    "competitors" TEXT NOT NULL,
    "businessModel" TEXT NOT NULL,
    "plannedPriceCents" BIGINT NOT NULL,
    "productionCostCents" BIGINT NOT NULL,
    "capitalNeedCents" BIGINT NOT NULL,
    "useOfFunds" TEXT NOT NULL,
    "askAmountCents" BIGINT NOT NULL,
    "offeredEquityBp" INTEGER NOT NULL,
    "submittedGameDay" INTEGER,
    "reviewScore" INTEGER,
    "reviewNotes" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "pitch_applications_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "pitch_events" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_applications_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_applications_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_documents" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "documentId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    CONSTRAINT "pitch_documents_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_documents_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "business_documents" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_decks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "documentId" TEXT,
    "slides" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pitch_decks_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_decks_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "business_documents" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_scores" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "investorId" TEXT,
    "stage" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    CONSTRAINT "pitch_scores_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_scores_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_appointments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "slotNumber" INTEGER NOT NULL,
    "slotGameDay" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    CONSTRAINT "pitch_appointments_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_appointments_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "pitch_events" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_presentations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "applicationId" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PREPARING',
    "overallScore" INTEGER,
    "startedAt" DATETIME,
    "finishedAt" DATETIME,
    CONSTRAINT "pitch_presentations_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_presentations_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "pitch_appointments" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "presentationId" TEXT NOT NULL,
    "investorId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    CONSTRAINT "pitch_questions_presentationId_fkey" FOREIGN KEY ("presentationId") REFERENCES "pitch_presentations" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "pitch_questions_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "pitch_answers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "questionId" TEXT NOT NULL,
    "selectedOptionKey" TEXT,
    "freeText" TEXT,
    "plausibilityScore" INTEGER NOT NULL,
    "investorReaction" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "pitch_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "pitch_questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investors" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "focus" TEXT NOT NULL,
    "isNpc" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "investors_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "investorId" TEXT NOT NULL,
    "bio" TEXT NOT NULL,
    "personality" JSONB NOT NULL,
    "negotiationStyle" TEXT NOT NULL,
    "riskTolerance" INTEGER NOT NULL,
    "expectedReturnBp" INTEGER NOT NULL,
    "minEquityBp" INTEGER NOT NULL DEFAULT 1000,
    "reputation" INTEGER NOT NULL DEFAULT 50,
    "avatarSeed" TEXT NOT NULL,
    CONSTRAINT "investor_profiles_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_preferences" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "investorId" TEXT NOT NULL,
    "industryId" TEXT NOT NULL,
    "affinity" INTEGER NOT NULL,
    CONSTRAINT "investor_preferences_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_preferences_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "industries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_budgets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "investorId" TEXT NOT NULL,
    "totalCents" BIGINT NOT NULL,
    "availableCents" BIGINT NOT NULL,
    "reservedCents" BIGINT NOT NULL DEFAULT 0,
    "maxTicketCents" BIGINT NOT NULL,
    CONSTRAINT "investor_budgets_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_offers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "investorId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "applicationId" TEXT,
    "amountCents" BIGINT NOT NULL,
    "equityBp" INTEGER NOT NULL,
    "conditions" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "createdGameDay" INTEGER NOT NULL,
    "expiresGameDay" INTEGER NOT NULL,
    "reservedCents" BIGINT NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "investor_offers_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_offers_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_offers_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "pitch_applications" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_negotiations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "offerId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "actor" TEXT NOT NULL,
    "userId" TEXT,
    "amountCents" BIGINT NOT NULL,
    "equityBp" INTEGER NOT NULL,
    "message" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "investor_negotiations_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "investor_offers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_negotiations_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "investor_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "investorId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,
    "journalEntryId" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "equityBp" INTEGER NOT NULL,
    "sharesIssued" INTEGER NOT NULL,
    "postMoneyValuationCents" BIGINT NOT NULL,
    "gameDay" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "investor_transactions_investorId_fkey" FOREIGN KEY ("investorId") REFERENCES "investors" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_transactions_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_transactions_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "investor_offers" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "investor_transactions_journalEntryId_fkey" FOREIGN KEY ("journalEntryId") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "startup_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "startup_ideas" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "categoryId" TEXT NOT NULL,
    "industryId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "targetGroup" TEXT NOT NULL,
    "startCapitalCents" BIGINT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "marketPotential" INTEGER NOT NULL,
    "developmentDays" INTEGER NOT NULL,
    "risks" JSONB NOT NULL,
    "businessModels" JSONB NOT NULL,
    "description" TEXT NOT NULL,
    CONSTRAINT "startup_ideas_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "startup_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "startup_ideas_industryId_fkey" FOREIGN KEY ("industryId") REFERENCES "industries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "startup_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "presets" JSONB NOT NULL,
    CONSTRAINT "startup_templates_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "startup_ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "startup_requirements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ideaId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amountCents" BIGINT,
    CONSTRAINT "startup_requirements_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "startup_ideas" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "authority_cases" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT,
    "authority" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "data" JSONB,
    "createdGameDay" INTEGER NOT NULL,
    "dueGameDay" INTEGER,
    "resolveGameDay" INTEGER,
    "completedGameDay" INTEGER,
    "remindedCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "authority_cases_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "authority_cases_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "authority_cases_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "letters" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT,
    "sender" TEXT NOT NULL,
    "authority" TEXT,
    "kind" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "gameDay" INTEGER NOT NULL,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "letters_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "letters_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "letters_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tax_filings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "taxType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "period" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "periodStartDay" INTEGER NOT NULL,
    "periodEndDay" INTEGER NOT NULL,
    "dueGameDay" INTEGER NOT NULL,
    "filedGameDay" INTEGER,
    "assessGameDay" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "figures" JSONB,
    "taxCents" BIGINT NOT NULL DEFAULT 0,
    "remindedCount" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "tax_filings_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tax_filings_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tax_filings_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "tax_liabilities" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "payer" TEXT NOT NULL,
    "taxType" TEXT,
    "kind" TEXT NOT NULL,
    "authority" TEXT NOT NULL DEFAULT 'FINANZAMT',
    "label" TEXT NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "paidCents" BIGINT NOT NULL DEFAULT 0,
    "dueGameDay" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "surchargeMonths" INTEGER NOT NULL DEFAULT 0,
    "dunningLevel" INTEGER NOT NULL DEFAULT 0,
    "filingId" TEXT,
    "taxYear" INTEGER,
    "createdGameDay" INTEGER NOT NULL,
    "paidGameDay" INTEGER,
    CONSTRAINT "tax_liabilities_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tax_liabilities_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tax_liabilities_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "tax_liabilities_filingId_fkey" FOREIGN KEY ("filingId") REFERENCES "tax_filings" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "bank_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "companyId" TEXT,
    "account" TEXT NOT NULL,
    "gameDay" INTEGER NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "balanceAfterCents" BIGINT NOT NULL,
    "counterparty" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    CONSTRAINT "bank_transactions_worldId_fkey" FOREIGN KEY ("worldId") REFERENCES "worlds" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "bank_transactions_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "world_members" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "bank_transactions_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "company_month_stats" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "revenueNetCents" BIGINT NOT NULL DEFAULT 0,
    "vatOutCents" BIGINT NOT NULL DEFAULT 0,
    "cogsNetCents" BIGINT NOT NULL DEFAULT 0,
    "vatInCents" BIGINT NOT NULL DEFAULT 0,
    "opexNetCents" BIGINT NOT NULL DEFAULT 0,
    "nonDeductibleCents" BIGINT NOT NULL DEFAULT 0,
    "units" INTEGER NOT NULL DEFAULT 0,
    "demandUnits" INTEGER NOT NULL DEFAULT 0,
    "lostUnits" INTEGER NOT NULL DEFAULT 0,
    "endBalanceCents" BIGINT NOT NULL DEFAULT 0,
    "reputation" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "company_month_stats_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_refreshTokenHash_key" ON "sessions"("refreshTokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- CreateIndex
CREATE INDEX "audit_logs_createdAt_idx" ON "audit_logs"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "worlds_slug_key" ON "worlds"("slug");

-- CreateIndex
CREATE INDEX "worlds_visibility_status_idx" ON "worlds"("visibility", "status");

-- CreateIndex
CREATE INDEX "world_members_userId_idx" ON "world_members"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "world_members_worldId_userId_key" ON "world_members"("worldId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "world_invites_code_key" ON "world_invites"("code");

-- CreateIndex
CREATE INDEX "world_events_worldId_createdAt_idx" ON "world_events"("worldId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "world_city_states_worldId_cityId_key" ON "world_city_states"("worldId", "cityId");

-- CreateIndex
CREATE INDEX "world_properties_worldId_cityId_status_idx" ON "world_properties"("worldId", "cityId", "status");

-- CreateIndex
CREATE INDEX "companies_worldId_status_idx" ON "companies"("worldId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "companies_worldId_name_key" ON "companies"("worldId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "company_members_companyId_userId_key" ON "company_members"("companyId", "userId");

-- CreateIndex
CREATE INDEX "shareholdings_companyId_idx" ON "shareholdings"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_worldId_ownerType_ownerId_code_key" ON "ledger_accounts"("worldId", "ownerType", "ownerId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_idempotencyKey_key" ON "journal_entries"("idempotencyKey");

-- CreateIndex
CREATE INDEX "journal_entries_worldId_gameDay_idx" ON "journal_entries"("worldId", "gameDay");

-- CreateIndex
CREATE INDEX "journal_lines_accountId_idx" ON "journal_lines"("accountId");

-- CreateIndex
CREATE UNIQUE INDEX "family_profiles_memberId_key" ON "family_profiles"("memberId");

-- CreateIndex
CREATE UNIQUE INDEX "family_budgets_familyProfileId_key" ON "family_budgets"("familyProfileId");

-- CreateIndex
CREATE UNIQUE INDEX "family_loans_offerId_key" ON "family_loans"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "founder_savings_memberId_key" ON "founder_savings"("memberId");

-- CreateIndex
CREATE INDEX "freelance_projects_worldId_status_idx" ON "freelance_projects"("worldId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "founder_income_idempotencyKey_key" ON "founder_income"("idempotencyKey");

-- CreateIndex
CREATE INDEX "founder_income_memberId_gameDay_idx" ON "founder_income"("memberId", "gameDay");

-- CreateIndex
CREATE INDEX "business_documents_worldId_ownerId_idx" ON "business_documents"("worldId", "ownerId");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_documentId_version_key" ON "document_versions"("documentId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_applications_eventId_companyId_key" ON "pitch_applications"("eventId", "companyId");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_documents_applicationId_documentId_key" ON "pitch_documents"("applicationId", "documentId");

-- CreateIndex
CREATE INDEX "pitch_scores_applicationId_stage_idx" ON "pitch_scores"("applicationId", "stage");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_appointments_applicationId_key" ON "pitch_appointments"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_appointments_eventId_slotNumber_key" ON "pitch_appointments"("eventId", "slotNumber");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_presentations_applicationId_key" ON "pitch_presentations"("applicationId");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_presentations_appointmentId_key" ON "pitch_presentations"("appointmentId");

-- CreateIndex
CREATE UNIQUE INDEX "pitch_answers_questionId_key" ON "pitch_answers"("questionId");

-- CreateIndex
CREATE UNIQUE INDEX "investors_worldId_key_key" ON "investors"("worldId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "investor_profiles_investorId_key" ON "investor_profiles"("investorId");

-- CreateIndex
CREATE UNIQUE INDEX "investor_preferences_investorId_industryId_key" ON "investor_preferences"("investorId", "industryId");

-- CreateIndex
CREATE UNIQUE INDEX "investor_budgets_investorId_key" ON "investor_budgets"("investorId");

-- CreateIndex
CREATE INDEX "investor_offers_companyId_status_idx" ON "investor_offers"("companyId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "investor_negotiations_offerId_round_key" ON "investor_negotiations"("offerId", "round");

-- CreateIndex
CREATE UNIQUE INDEX "investor_transactions_offerId_key" ON "investor_transactions"("offerId");

-- CreateIndex
CREATE UNIQUE INDEX "investor_transactions_journalEntryId_key" ON "investor_transactions"("journalEntryId");

-- CreateIndex
CREATE INDEX "authority_cases_worldId_status_resolveGameDay_idx" ON "authority_cases"("worldId", "status", "resolveGameDay");

-- CreateIndex
CREATE INDEX "authority_cases_worldId_status_dueGameDay_idx" ON "authority_cases"("worldId", "status", "dueGameDay");

-- CreateIndex
CREATE INDEX "authority_cases_memberId_idx" ON "authority_cases"("memberId");

-- CreateIndex
CREATE INDEX "letters_memberId_gameDay_idx" ON "letters"("memberId", "gameDay");

-- CreateIndex
CREATE INDEX "tax_filings_worldId_status_dueGameDay_idx" ON "tax_filings"("worldId", "status", "dueGameDay");

-- CreateIndex
CREATE INDEX "tax_filings_worldId_status_assessGameDay_idx" ON "tax_filings"("worldId", "status", "assessGameDay");

-- CreateIndex
CREATE UNIQUE INDEX "tax_filings_companyId_taxType_year_period_key" ON "tax_filings"("companyId", "taxType", "year", "period");

-- CreateIndex
CREATE INDEX "tax_liabilities_worldId_status_dueGameDay_idx" ON "tax_liabilities"("worldId", "status", "dueGameDay");

-- CreateIndex
CREATE INDEX "tax_liabilities_companyId_status_idx" ON "tax_liabilities"("companyId", "status");

-- CreateIndex
CREATE INDEX "bank_transactions_memberId_account_gameDay_idx" ON "bank_transactions"("memberId", "account", "gameDay");

-- CreateIndex
CREATE INDEX "bank_transactions_worldId_gameDay_idx" ON "bank_transactions"("worldId", "gameDay");

-- CreateIndex
CREATE UNIQUE INDEX "company_month_stats_companyId_year_month_key" ON "company_month_stats"("companyId", "year", "month");

