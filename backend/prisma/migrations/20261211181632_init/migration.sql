-- CreateTable
CREATE TABLE `users` (
    `id` VARCHAR(191) NOT NULL,
    `email` VARCHAR(190) NOT NULL,
    `username` VARCHAR(32) NOT NULL,
    `displayName` VARCHAR(60) NOT NULL,
    `passwordHash` VARCHAR(100) NOT NULL,
    `role` ENUM('PLAYER', 'MODERATOR', 'ADMIN') NOT NULL DEFAULT 'PLAYER',
    `status` ENUM('ACTIVE', 'BANNED') NOT NULL DEFAULT 'ACTIVE',
    `lastLoginAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `users_email_key`(`email`),
    UNIQUE INDEX `users_username_key`(`username`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `sessions` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `refreshTokenHash` VARCHAR(64) NOT NULL,
    `clientType` ENUM('WEB', 'DESKTOP') NOT NULL DEFAULT 'WEB',
    `userAgent` VARCHAR(255) NULL,
    `ipAddress` VARCHAR(64) NULL,
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `lastUsedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `sessions_refreshTokenHash_key`(`refreshTokenHash`),
    INDEX `sessions_userId_idx`(`userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `audit_logs` (
    `id` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NULL,
    `worldId` VARCHAR(191) NULL,
    `action` VARCHAR(80) NOT NULL,
    `details` JSON NULL,
    `ipAddress` VARCHAR(64) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `audit_logs_action_idx`(`action`),
    INDEX `audit_logs_createdAt_idx`(`createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `server_settings` (
    `key` VARCHAR(80) NOT NULL,
    `value` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    PRIMARY KEY (`key`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `worlds` (
    `id` VARCHAR(191) NOT NULL,
    `name` VARCHAR(60) NOT NULL,
    `slug` VARCHAR(80) NOT NULL,
    `description` VARCHAR(500) NOT NULL DEFAULT '',
    `visibility` ENUM('PUBLIC', 'PRIVATE') NOT NULL,
    `mode` ENUM('CAREER', 'SANDBOX') NOT NULL,
    `difficulty` ENUM('EASY', 'NORMAL', 'HARD', 'REALISTIC') NOT NULL,
    `status` ENUM('ACTIVE', 'PAUSED', 'ARCHIVED') NOT NULL DEFAULT 'ACTIVE',
    `maxPlayers` INTEGER NOT NULL DEFAULT 50,
    `ownerId` VARCHAR(191) NOT NULL,
    `settings` JSON NULL,
    `gameStartDate` DATE NOT NULL,
    `currentGameDay` INTEGER NOT NULL DEFAULT 0,
    `dayProgressMs` INTEGER NOT NULL DEFAULT 0,
    `msPerGameDay` INTEGER NOT NULL DEFAULT 600000,
    `lastTickAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `clockVersion` INTEGER NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `worlds_slug_key`(`slug`),
    INDEX `worlds_visibility_status_idx`(`visibility`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `world_members` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `role` ENUM('OWNER', 'ADMIN', 'PLAYER') NOT NULL DEFAULT 'PLAYER',
    `foundingPath` ENUM('FAMILY', 'BOOTSTRAP', 'INVESTOR') NULL,
    `joinedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `lastSeenAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `world_members_userId_idx`(`userId`),
    UNIQUE INDEX `world_members_worldId_userId_key`(`worldId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `world_invites` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `code` VARCHAR(40) NOT NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `maxUses` INTEGER NOT NULL DEFAULT 10,
    `uses` INTEGER NOT NULL DEFAULT 0,
    `expiresAt` DATETIME(3) NOT NULL,
    `revokedAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `world_invites_code_key`(`code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `world_events` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `gameDay` INTEGER NOT NULL,
    `type` VARCHAR(60) NOT NULL,
    `message` VARCHAR(500) NOT NULL,
    `data` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `world_events_worldId_createdAt_idx`(`worldId`, `createdAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `industries` (
    `id` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `category` VARCHAR(30) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `grossMarginBp` INTEGER NOT NULL,
    `capitalIntensity` INTEGER NOT NULL,
    `regulation` INTEGER NOT NULL,
    `marketGrowthBp` INTEGER NOT NULL,
    `avgMonthlyWageCents` BIGINT NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `regions` (
    `id` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `country` VARCHAR(2) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `cities` (
    `id` VARCHAR(40) NOT NULL,
    `regionId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `latitude` DOUBLE NOT NULL,
    `longitude` DOUBLE NOT NULL,
    `population` INTEGER NOT NULL,
    `purchasingPower` INTEGER NOT NULL DEFAULT 100,
    `rentIndex` INTEGER NOT NULL DEFAULT 100,
    `wageIndex` INTEGER NOT NULL DEFAULT 100,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `world_city_states` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `cityId` VARCHAR(191) NOT NULL,
    `economyIndex` INTEGER NOT NULL DEFAULT 100,
    `demandIndex` INTEGER NOT NULL DEFAULT 100,
    `unemploymentBp` INTEGER NOT NULL DEFAULT 550,

    UNIQUE INDEX `world_city_states_worldId_cityId_key`(`worldId`, `cityId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `world_properties` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `cityId` VARCHAR(191) NOT NULL,
    `type` ENUM('OFFICE', 'WORKSHOP', 'WAREHOUSE', 'PRODUCTION', 'RETAIL', 'COWORKING') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `sizeSqm` INTEGER NOT NULL,
    `monthlyRentCents` BIGINT NOT NULL,
    `purchasePriceCents` BIGINT NOT NULL,
    `status` ENUM('AVAILABLE', 'RENTED', 'SOLD') NOT NULL DEFAULT 'AVAILABLE',
    `tenantCompanyId` VARCHAR(191) NULL,
    `leaseStartGameDay` INTEGER NULL,

    INDEX `world_properties_worldId_cityId_status_idx`(`worldId`, `cityId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `companies` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `legalForm` ENUM('EINZELUNTERNEHMEN', 'GBR', 'UG', 'GMBH', 'AG') NOT NULL,
    `industryId` VARCHAR(191) NOT NULL,
    `status` ENUM('PLANNING', 'FOUNDED', 'ACTIVE', 'INSOLVENT', 'DISSOLVED') NOT NULL DEFAULT 'PLANNING',
    `foundingPath` ENUM('FAMILY', 'BOOTSTRAP', 'INVESTOR') NOT NULL,
    `headquartersCityId` VARCHAR(191) NULL,
    `description` VARCHAR(1000) NOT NULL DEFAULT '',
    `isNpc` BOOLEAN NOT NULL DEFAULT false,
    `totalShares` INTEGER NOT NULL DEFAULT 10000,
    `shareCapitalCents` BIGINT NOT NULL DEFAULT 0,
    `foundedGameDay` INTEGER NULL,
    `createdById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `companies_worldId_name_key`(`worldId`, `name`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_members` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `userId` VARCHAR(191) NOT NULL,
    `role` ENUM('FOUNDER', 'COFOUNDER', 'MANAGER') NOT NULL,
    `joinedAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `company_members_companyId_userId_key`(`companyId`, `userId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `shareholdings` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `holderType` ENUM('USER', 'INVESTOR', 'COMPANY') NOT NULL,
    `userId` VARCHAR(191) NULL,
    `investorId` VARCHAR(191) NULL,
    `holderCompanyId` VARCHAR(191) NULL,
    `shares` INTEGER NOT NULL,
    `rights` JSON NULL,
    `acquiredGameDay` INTEGER NOT NULL,

    INDEX `shareholdings_companyId_idx`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `ledger_accounts` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `ownerType` ENUM('COMPANY', 'FOUNDER', 'INVESTOR', 'SYSTEM') NOT NULL,
    `ownerId` VARCHAR(40) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `code` VARCHAR(10) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `type` ENUM('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE') NOT NULL,
    `balanceCents` BIGINT NOT NULL DEFAULT 0,

    UNIQUE INDEX `ledger_accounts_worldId_ownerType_ownerId_code_key`(`worldId`, `ownerType`, `ownerId`, `code`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `journal_entries` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `gameDay` INTEGER NOT NULL,
    `description` VARCHAR(255) NOT NULL,
    `idempotencyKey` VARCHAR(120) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `journal_entries_idempotencyKey_key`(`idempotencyKey`),
    INDEX `journal_entries_worldId_gameDay_idx`(`worldId`, `gameDay`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `journal_lines` (
    `id` VARCHAR(191) NOT NULL,
    `entryId` VARCHAR(191) NOT NULL,
    `accountId` VARCHAR(191) NOT NULL,
    `debitCents` BIGINT NOT NULL DEFAULT 0,
    `creditCents` BIGINT NOT NULL DEFAULT 0,

    INDEX `journal_lines_accountId_idx`(`accountId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `loans` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `lenderName` VARCHAR(80) NOT NULL,
    `principalCents` BIGINT NOT NULL,
    `outstandingCents` BIGINT NOT NULL,
    `interestRateBp` INTEGER NOT NULL,
    `termMonths` INTEGER NOT NULL,
    `monthlyPaymentCents` BIGINT NOT NULL,
    `status` ENUM('REQUESTED', 'ACTIVE', 'REPAID', 'DEFAULTED', 'REJECTED') NOT NULL DEFAULT 'REQUESTED',
    `startGameDay` INTEGER NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_profiles` (
    `id` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `familyName` VARCHAR(80) NOT NULL,
    `wealthLevel` ENUM('LOW', 'MIDDLE', 'UPPER_MIDDLE', 'WEALTHY') NOT NULL,
    `willingness` INTEGER NOT NULL,
    `relationship` INTEGER NOT NULL DEFAULT 70,
    `conditions` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `family_profiles_memberId_key`(`memberId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_budgets` (
    `id` VARCHAR(191) NOT NULL,
    `familyProfileId` VARCHAR(191) NOT NULL,
    `totalBudgetCents` BIGINT NOT NULL,
    `availableCents` BIGINT NOT NULL,
    `monthlySupportCapacityCents` BIGINT NOT NULL,
    `requestsPerYear` INTEGER NOT NULL DEFAULT 2,
    `requestsUsedThisYear` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `family_budgets_familyProfileId_key`(`familyProfileId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_support_offers` (
    `id` VARCHAR(191) NOT NULL,
    `familyProfileId` VARCHAR(191) NOT NULL,
    `type` ENUM('ONE_TIME_GIFT', 'MONTHLY_SUPPORT', 'INTEREST_FREE_LOAN', 'LOAN_WITH_REPAYMENT', 'NON_REPAYABLE_GRANT', 'LIMITED_STARTING_CAPITAL') NOT NULL,
    `amountCents` BIGINT NOT NULL DEFAULT 0,
    `monthlyAmountCents` BIGINT NOT NULL DEFAULT 0,
    `months` INTEGER NOT NULL DEFAULT 0,
    `interestRateBp` INTEGER NOT NULL DEFAULT 0,
    `conditions` JSON NULL,
    `reason` VARCHAR(1000) NULL,
    `status` ENUM('REQUESTED', 'OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN') NOT NULL DEFAULT 'OFFERED',
    `createdGameDay` INTEGER NOT NULL,
    `decidedGameDay` INTEGER NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_loans` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `principalCents` BIGINT NOT NULL,
    `outstandingCents` BIGINT NOT NULL,
    `interestRateBp` INTEGER NOT NULL,
    `monthlyRepaymentCents` BIGINT NOT NULL,
    `graceMonths` INTEGER NOT NULL DEFAULT 0,
    `startGameDay` INTEGER NOT NULL,
    `status` ENUM('ACTIVE', 'REPAID', 'OVERDUE', 'FORGIVEN') NOT NULL DEFAULT 'ACTIVE',

    UNIQUE INDEX `family_loans_offerId_key`(`offerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `family_support_history` (
    `id` VARCHAR(191) NOT NULL,
    `familyProfileId` VARCHAR(191) NOT NULL,
    `eventType` VARCHAR(60) NOT NULL,
    `amountCents` BIGINT NOT NULL DEFAULT 0,
    `gameDay` INTEGER NOT NULL,
    `note` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `founder_savings` (
    `id` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `initialCents` BIGINT NOT NULL,
    `balanceCents` BIGINT NOT NULL,
    `monthlyLivingCostCents` BIGINT NOT NULL DEFAULT 110000,

    UNIQUE INDEX `founder_savings_memberId_key`(`memberId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `side_jobs` (
    `id` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `employer` VARCHAR(120) NOT NULL,
    `hoursPerWeek` INTEGER NOT NULL,
    `hourlyWageCents` BIGINT NOT NULL,
    `startGameDay` INTEGER NOT NULL,
    `endGameDay` INTEGER NULL,
    `status` ENUM('OPEN', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'ACTIVE',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `freelance_projects` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `industryId` VARCHAR(191) NULL,
    `title` VARCHAR(160) NOT NULL,
    `description` VARCHAR(1000) NOT NULL,
    `clientName` VARCHAR(120) NOT NULL,
    `budgetCents` BIGINT NOT NULL,
    `effortDays` INTEGER NOT NULL,
    `requiredSkill` INTEGER NOT NULL DEFAULT 1,
    `expiresGameDay` INTEGER NOT NULL,
    `status` ENUM('OPEN', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'OPEN',

    INDEX `freelance_projects_worldId_status_idx`(`worldId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `freelance_orders` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `agreedPriceCents` BIGINT NOT NULL,
    `startGameDay` INTEGER NOT NULL,
    `dueGameDay` INTEGER NOT NULL,
    `quality` INTEGER NULL,
    `status` ENUM('OPEN', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'FAILED') NOT NULL DEFAULT 'ACTIVE',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `founder_income` (
    `id` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `source` ENUM('SIDE_JOB', 'FREELANCE', 'SERVICE', 'PRESALE', 'CUSTOMER_DEPOSIT', 'SAVINGS_INTEREST', 'FAMILY') NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `gameDay` INTEGER NOT NULL,
    `referenceId` VARCHAR(40) NULL,
    `note` VARCHAR(255) NULL,
    `idempotencyKey` VARCHAR(120) NOT NULL,

    UNIQUE INDEX `founder_income_idempotencyKey_key`(`idempotencyKey`),
    INDEX `founder_income_memberId_gameDay_idx`(`memberId`, `gameDay`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `business_documents` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `ownerId` VARCHAR(191) NOT NULL,
    `type` ENUM('BUSINESS_PLAN', 'EXECUTIVE_SUMMARY', 'PITCH_DECK', 'FINANCIAL_PLAN', 'REVENUE_FORECAST', 'COST_PLAN', 'MARKET_ANALYSIS', 'COMPETITOR_ANALYSIS', 'PRODUCT_DESCRIPTION', 'MARKETING_STRATEGY', 'FOUNDER_PROFILE', 'CAPITAL_REQUIREMENTS_PLAN') NOT NULL,
    `title` VARCHAR(160) NOT NULL,
    `status` ENUM('DRAFT', 'FINAL', 'SUBMITTED') NOT NULL DEFAULT 'DRAFT',
    `currentVersion` INTEGER NOT NULL DEFAULT 1,
    `qualityScore` INTEGER NULL,
    `scoreDetails` JSON NULL,
    `templateId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `business_documents_worldId_ownerId_idx`(`worldId`, `ownerId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_versions` (
    `id` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,
    `content` JSON NOT NULL,
    `note` VARCHAR(255) NULL,
    `createdById` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `document_versions_documentId_version_key`(`documentId`, `version`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_templates` (
    `id` VARCHAR(191) NOT NULL,
    `type` ENUM('BUSINESS_PLAN', 'EXECUTIVE_SUMMARY', 'PITCH_DECK', 'FINANCIAL_PLAN', 'REVENUE_FORECAST', 'COST_PLAN', 'MARKET_ANALYSIS', 'COMPETITOR_ANALYSIS', 'PRODUCT_DESCRIPTION', 'MARKETING_STRATEGY', 'FOUNDER_PROFILE', 'CAPITAL_REQUIREMENTS_PLAN') NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `description` VARCHAR(500) NOT NULL,
    `industryId` VARCHAR(191) NULL,
    `content` JSON NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `document_exports` (
    `id` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NOT NULL,
    `versionId` VARCHAR(191) NOT NULL,
    `format` VARCHAR(10) NOT NULL DEFAULT 'PDF',
    `filePath` VARCHAR(255) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_events` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `showName` VARCHAR(80) NOT NULL,
    `applicationDeadlineGameDay` INTEGER NOT NULL,
    `eventGameDay` INTEGER NOT NULL,
    `maxSlots` INTEGER NOT NULL DEFAULT 8,
    `status` ENUM('ANNOUNCED', 'APPLICATIONS_OPEN', 'APPLICATIONS_CLOSED', 'RUNNING', 'FINISHED') NOT NULL DEFAULT 'APPLICATIONS_OPEN',

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_event_jury` (
    `eventId` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,

    PRIMARY KEY (`eventId`, `investorId`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_applications` (
    `id` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `status` ENUM('DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'ACCEPTED', 'REJECTED', 'PITCHED', 'WITHDRAWN') NOT NULL DEFAULT 'DRAFT',
    `problem` TEXT NOT NULL,
    `solution` TEXT NOT NULL,
    `targetGroup` TEXT NOT NULL,
    `marketPotential` TEXT NOT NULL,
    `marketSizeCents` BIGINT NOT NULL DEFAULT 0,
    `competitors` TEXT NOT NULL,
    `businessModel` TEXT NOT NULL,
    `plannedPriceCents` BIGINT NOT NULL,
    `productionCostCents` BIGINT NOT NULL,
    `capitalNeedCents` BIGINT NOT NULL,
    `useOfFunds` TEXT NOT NULL,
    `askAmountCents` BIGINT NOT NULL,
    `offeredEquityBp` INTEGER NOT NULL,
    `submittedGameDay` INTEGER NULL,
    `reviewScore` INTEGER NULL,
    `reviewNotes` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `pitch_applications_eventId_companyId_key`(`eventId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_documents` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NOT NULL,
    `version` INTEGER NOT NULL,

    UNIQUE INDEX `pitch_documents_applicationId_documentId_key`(`applicationId`, `documentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_decks` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `documentId` VARCHAR(191) NULL,
    `slides` JSON NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_scores` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NULL,
    `stage` ENUM('PRE_REVIEW', 'PRESENTATION', 'FINAL') NOT NULL,
    `category` VARCHAR(40) NOT NULL,
    `score` INTEGER NOT NULL,
    `comment` VARCHAR(500) NULL,

    INDEX `pitch_scores_applicationId_stage_idx`(`applicationId`, `stage`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_appointments` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `eventId` VARCHAR(191) NOT NULL,
    `slotNumber` INTEGER NOT NULL,
    `slotGameDay` INTEGER NOT NULL,
    `status` ENUM('SCHEDULED', 'CHECKED_IN', 'COMPLETED', 'MISSED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',

    UNIQUE INDEX `pitch_appointments_applicationId_key`(`applicationId`),
    UNIQUE INDEX `pitch_appointments_eventId_slotNumber_key`(`eventId`, `slotNumber`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_presentations` (
    `id` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NOT NULL,
    `appointmentId` VARCHAR(191) NOT NULL,
    `status` ENUM('PREPARING', 'PRESENTING', 'QUESTIONS', 'DELIBERATION', 'OFFERS', 'CLOSED') NOT NULL DEFAULT 'PREPARING',
    `overallScore` INTEGER NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,

    UNIQUE INDEX `pitch_presentations_applicationId_key`(`applicationId`),
    UNIQUE INDEX `pitch_presentations_appointmentId_key`(`appointmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_questions` (
    `id` VARCHAR(191) NOT NULL,
    `presentationId` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `topic` VARCHAR(40) NOT NULL,
    `text` VARCHAR(500) NOT NULL,
    `options` JSON NOT NULL,
    `sortOrder` INTEGER NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `pitch_answers` (
    `id` VARCHAR(191) NOT NULL,
    `questionId` VARCHAR(191) NOT NULL,
    `selectedOptionKey` VARCHAR(20) NULL,
    `freeText` TEXT NULL,
    `plausibilityScore` INTEGER NOT NULL,
    `investorReaction` VARCHAR(255) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `pitch_answers_questionId_key`(`questionId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investors` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `key` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `focus` VARCHAR(120) NOT NULL,
    `isNpc` BOOLEAN NOT NULL DEFAULT true,
    `active` BOOLEAN NOT NULL DEFAULT true,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `investors_worldId_key_key`(`worldId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_profiles` (
    `id` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `bio` TEXT NOT NULL,
    `personality` JSON NOT NULL,
    `negotiationStyle` ENUM('FAIR', 'AGGRESSIVE', 'ANALYTICAL', 'PATIENT', 'IMPULSIVE') NOT NULL,
    `riskTolerance` INTEGER NOT NULL,
    `expectedReturnBp` INTEGER NOT NULL,
    `minEquityBp` INTEGER NOT NULL DEFAULT 1000,
    `reputation` INTEGER NOT NULL DEFAULT 50,
    `avatarSeed` VARCHAR(40) NOT NULL,

    UNIQUE INDEX `investor_profiles_investorId_key`(`investorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_preferences` (
    `id` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `industryId` VARCHAR(191) NOT NULL,
    `affinity` INTEGER NOT NULL,

    UNIQUE INDEX `investor_preferences_investorId_industryId_key`(`investorId`, `industryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_budgets` (
    `id` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `totalCents` BIGINT NOT NULL,
    `availableCents` BIGINT NOT NULL,
    `reservedCents` BIGINT NOT NULL DEFAULT 0,
    `maxTicketCents` BIGINT NOT NULL,

    UNIQUE INDEX `investor_budgets_investorId_key`(`investorId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_offers` (
    `id` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `applicationId` VARCHAR(191) NULL,
    `amountCents` BIGINT NOT NULL,
    `equityBp` INTEGER NOT NULL,
    `conditions` JSON NULL,
    `status` ENUM('OPEN', 'COUNTERED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED') NOT NULL DEFAULT 'OPEN',
    `createdGameDay` INTEGER NOT NULL,
    `expiresGameDay` INTEGER NOT NULL,
    `reservedCents` BIGINT NOT NULL DEFAULT 0,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `investor_offers_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_negotiations` (
    `id` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `round` INTEGER NOT NULL,
    `actor` ENUM('FOUNDER', 'INVESTOR') NOT NULL,
    `userId` VARCHAR(191) NULL,
    `amountCents` BIGINT NOT NULL,
    `equityBp` INTEGER NOT NULL,
    `message` VARCHAR(1000) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `investor_negotiations_offerId_round_key`(`offerId`, `round`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `investor_transactions` (
    `id` VARCHAR(191) NOT NULL,
    `investorId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `offerId` VARCHAR(191) NOT NULL,
    `journalEntryId` VARCHAR(191) NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `equityBp` INTEGER NOT NULL,
    `sharesIssued` INTEGER NOT NULL,
    `postMoneyValuationCents` BIGINT NOT NULL,
    `gameDay` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `investor_transactions_offerId_key`(`offerId`),
    UNIQUE INDEX `investor_transactions_journalEntryId_key`(`journalEntryId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `startup_categories` (
    `id` VARCHAR(40) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `description` VARCHAR(500) NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `startup_ideas` (
    `id` VARCHAR(60) NOT NULL,
    `categoryId` VARCHAR(191) NOT NULL,
    `industryId` VARCHAR(191) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `product` VARCHAR(500) NOT NULL,
    `targetGroup` VARCHAR(300) NOT NULL,
    `startCapitalCents` BIGINT NOT NULL,
    `difficulty` ENUM('EASY', 'NORMAL', 'HARD', 'REALISTIC') NOT NULL,
    `marketPotential` INTEGER NOT NULL,
    `developmentDays` INTEGER NOT NULL,
    `risks` JSON NOT NULL,
    `businessModels` JSON NOT NULL,
    `description` TEXT NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `startup_templates` (
    `id` VARCHAR(191) NOT NULL,
    `ideaId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(120) NOT NULL,
    `presets` JSON NOT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `startup_requirements` (
    `id` VARCHAR(191) NOT NULL,
    `ideaId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(40) NOT NULL,
    `description` VARCHAR(300) NOT NULL,
    `amountCents` BIGINT NULL,

    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `sessions` ADD CONSTRAINT `sessions_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `audit_logs` ADD CONSTRAINT `audit_logs_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `worlds` ADD CONSTRAINT `worlds_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_members` ADD CONSTRAINT `world_members_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_members` ADD CONSTRAINT `world_members_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_invites` ADD CONSTRAINT `world_invites_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_invites` ADD CONSTRAINT `world_invites_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_events` ADD CONSTRAINT `world_events_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `cities` ADD CONSTRAINT `cities_regionId_fkey` FOREIGN KEY (`regionId`) REFERENCES `regions`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_city_states` ADD CONSTRAINT `world_city_states_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_city_states` ADD CONSTRAINT `world_city_states_cityId_fkey` FOREIGN KEY (`cityId`) REFERENCES `cities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_properties` ADD CONSTRAINT `world_properties_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_properties` ADD CONSTRAINT `world_properties_cityId_fkey` FOREIGN KEY (`cityId`) REFERENCES `cities`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `world_properties` ADD CONSTRAINT `world_properties_tenantCompanyId_fkey` FOREIGN KEY (`tenantCompanyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_headquartersCityId_fkey` FOREIGN KEY (`headquartersCityId`) REFERENCES `cities`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_members` ADD CONSTRAINT `company_members_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_members` ADD CONSTRAINT `company_members_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shareholdings` ADD CONSTRAINT `shareholdings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shareholdings` ADD CONSTRAINT `shareholdings_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shareholdings` ADD CONSTRAINT `shareholdings_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `shareholdings` ADD CONSTRAINT `shareholdings_holderCompanyId_fkey` FOREIGN KEY (`holderCompanyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ledger_accounts` ADD CONSTRAINT `ledger_accounts_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `ledger_accounts` ADD CONSTRAINT `ledger_accounts_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `journal_entries` ADD CONSTRAINT `journal_entries_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `journal_entries` ADD CONSTRAINT `journal_entries_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `journal_lines` ADD CONSTRAINT `journal_lines_entryId_fkey` FOREIGN KEY (`entryId`) REFERENCES `journal_entries`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `journal_lines` ADD CONSTRAINT `journal_lines_accountId_fkey` FOREIGN KEY (`accountId`) REFERENCES `ledger_accounts`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loans` ADD CONSTRAINT `loans_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `loans` ADD CONSTRAINT `loans_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_profiles` ADD CONSTRAINT `family_profiles_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_budgets` ADD CONSTRAINT `family_budgets_familyProfileId_fkey` FOREIGN KEY (`familyProfileId`) REFERENCES `family_profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_support_offers` ADD CONSTRAINT `family_support_offers_familyProfileId_fkey` FOREIGN KEY (`familyProfileId`) REFERENCES `family_profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_loans` ADD CONSTRAINT `family_loans_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `family_support_offers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `family_support_history` ADD CONSTRAINT `family_support_history_familyProfileId_fkey` FOREIGN KEY (`familyProfileId`) REFERENCES `family_profiles`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `founder_savings` ADD CONSTRAINT `founder_savings_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `side_jobs` ADD CONSTRAINT `side_jobs_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `freelance_projects` ADD CONSTRAINT `freelance_projects_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `freelance_projects` ADD CONSTRAINT `freelance_projects_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `freelance_orders` ADD CONSTRAINT `freelance_orders_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `freelance_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `freelance_orders` ADD CONSTRAINT `freelance_orders_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `founder_income` ADD CONSTRAINT `founder_income_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `business_documents` ADD CONSTRAINT `business_documents_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `business_documents` ADD CONSTRAINT `business_documents_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `business_documents` ADD CONSTRAINT `business_documents_ownerId_fkey` FOREIGN KEY (`ownerId`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `business_documents` ADD CONSTRAINT `business_documents_templateId_fkey` FOREIGN KEY (`templateId`) REFERENCES `document_templates`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `business_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_versions` ADD CONSTRAINT `document_versions_createdById_fkey` FOREIGN KEY (`createdById`) REFERENCES `users`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_templates` ADD CONSTRAINT `document_templates_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_exports` ADD CONSTRAINT `document_exports_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `business_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `document_exports` ADD CONSTRAINT `document_exports_versionId_fkey` FOREIGN KEY (`versionId`) REFERENCES `document_versions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_events` ADD CONSTRAINT `pitch_events_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_event_jury` ADD CONSTRAINT `pitch_event_jury_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `pitch_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_event_jury` ADD CONSTRAINT `pitch_event_jury_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_applications` ADD CONSTRAINT `pitch_applications_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `pitch_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_applications` ADD CONSTRAINT `pitch_applications_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_applications` ADD CONSTRAINT `pitch_applications_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_documents` ADD CONSTRAINT `pitch_documents_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_documents` ADD CONSTRAINT `pitch_documents_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `business_documents`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_decks` ADD CONSTRAINT `pitch_decks_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_decks` ADD CONSTRAINT `pitch_decks_documentId_fkey` FOREIGN KEY (`documentId`) REFERENCES `business_documents`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_scores` ADD CONSTRAINT `pitch_scores_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_scores` ADD CONSTRAINT `pitch_scores_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_appointments` ADD CONSTRAINT `pitch_appointments_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_appointments` ADD CONSTRAINT `pitch_appointments_eventId_fkey` FOREIGN KEY (`eventId`) REFERENCES `pitch_events`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_presentations` ADD CONSTRAINT `pitch_presentations_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_presentations` ADD CONSTRAINT `pitch_presentations_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `pitch_appointments`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_questions` ADD CONSTRAINT `pitch_questions_presentationId_fkey` FOREIGN KEY (`presentationId`) REFERENCES `pitch_presentations`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_questions` ADD CONSTRAINT `pitch_questions_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pitch_answers` ADD CONSTRAINT `pitch_answers_questionId_fkey` FOREIGN KEY (`questionId`) REFERENCES `pitch_questions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investors` ADD CONSTRAINT `investors_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_profiles` ADD CONSTRAINT `investor_profiles_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_preferences` ADD CONSTRAINT `investor_preferences_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_preferences` ADD CONSTRAINT `investor_preferences_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_budgets` ADD CONSTRAINT `investor_budgets_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_offers` ADD CONSTRAINT `investor_offers_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_offers` ADD CONSTRAINT `investor_offers_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_offers` ADD CONSTRAINT `investor_offers_applicationId_fkey` FOREIGN KEY (`applicationId`) REFERENCES `pitch_applications`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_negotiations` ADD CONSTRAINT `investor_negotiations_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `investor_offers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_negotiations` ADD CONSTRAINT `investor_negotiations_userId_fkey` FOREIGN KEY (`userId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_transactions` ADD CONSTRAINT `investor_transactions_investorId_fkey` FOREIGN KEY (`investorId`) REFERENCES `investors`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_transactions` ADD CONSTRAINT `investor_transactions_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_transactions` ADD CONSTRAINT `investor_transactions_offerId_fkey` FOREIGN KEY (`offerId`) REFERENCES `investor_offers`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `investor_transactions` ADD CONSTRAINT `investor_transactions_journalEntryId_fkey` FOREIGN KEY (`journalEntryId`) REFERENCES `journal_entries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `startup_ideas` ADD CONSTRAINT `startup_ideas_categoryId_fkey` FOREIGN KEY (`categoryId`) REFERENCES `startup_categories`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `startup_ideas` ADD CONSTRAINT `startup_ideas_industryId_fkey` FOREIGN KEY (`industryId`) REFERENCES `industries`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `startup_templates` ADD CONSTRAINT `startup_templates_ideaId_fkey` FOREIGN KEY (`ideaId`) REFERENCES `startup_ideas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `startup_requirements` ADD CONSTRAINT `startup_requirements_ideaId_fkey` FOREIGN KEY (`ideaId`) REFERENCES `startup_ideas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
