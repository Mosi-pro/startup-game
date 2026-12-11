-- AlterTable
ALTER TABLE `cities` ADD COLUMN `tradeRegFeeCents` INTEGER NOT NULL DEFAULT 3000,
    ADD COLUMN `tradeTaxRate` INTEGER NOT NULL DEFAULT 400;

-- AlterTable
ALTER TABLE `companies` ADD COLUMN `autoDebit` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `bankBalanceCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `expectedProfitCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `kleinunternehmer` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `lossCarryForwardCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `marketingMonthlyCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `operatingSinceDay` INTEGER NULL,
    ADD COLUMN `ownerMemberId` VARCHAR(191) NULL,
    ADD COLUMN `prepayIncomeQuarterCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `prepayTradeQuarterCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `priceCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `registerNumber` VARCHAR(30) NULL,
    ADD COLUMN `reputation` INTEGER NOT NULL DEFAULT 250,
    ADD COLUMN `taxNumber` VARCHAR(20) NULL,
    ADD COLUMN `tradeLossCarryForwardCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `vatPeriod` ENUM('NONE', 'MONTHLY', 'QUARTERLY', 'YEARLY') NOT NULL DEFAULT 'NONE';

-- AlterTable
ALTER TABLE `founder_savings` ADD COLUMN `healthInsuranceBaseCents` BIGINT NOT NULL DEFAULT 124833;

-- CreateTable
CREATE TABLE `authority_cases` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE') NOT NULL,
    `kind` VARCHAR(40) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `status` ENUM('WAITING_PLAYER', 'PROCESSING', 'DONE', 'OVERDUE', 'CANCELLED') NOT NULL,
    `data` JSON NULL,
    `createdGameDay` INTEGER NOT NULL,
    `dueGameDay` INTEGER NULL,
    `resolveGameDay` INTEGER NULL,
    `completedGameDay` INTEGER NULL,
    `remindedCount` INTEGER NOT NULL DEFAULT 0,

    INDEX `authority_cases_worldId_status_resolveGameDay_idx`(`worldId`, `status`, `resolveGameDay`),
    INDEX `authority_cases_worldId_status_dueGameDay_idx`(`worldId`, `status`, `dueGameDay`),
    INDEX `authority_cases_memberId_idx`(`memberId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `letters` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `sender` VARCHAR(80) NOT NULL,
    `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE') NULL,
    `kind` ENUM('INFO', 'BESCHEID', 'AUFFORDERUNG', 'MAHNUNG', 'WARNUNG', 'RECHNUNG') NOT NULL,
    `subject` VARCHAR(160) NOT NULL,
    `body` TEXT NOT NULL,
    `gameDay` INTEGER NOT NULL,
    `readAt` DATETIME(3) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `letters_memberId_gameDay_idx`(`memberId`, `gameDay`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tax_filings` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `taxType` ENUM('UST_VA', 'UST_JAHR', 'EST', 'KST', 'GEWST') NOT NULL,
    `year` INTEGER NOT NULL,
    `period` INTEGER NOT NULL,
    `label` VARCHAR(80) NOT NULL,
    `periodStartDay` INTEGER NOT NULL,
    `periodEndDay` INTEGER NOT NULL,
    `dueGameDay` INTEGER NOT NULL,
    `filedGameDay` INTEGER NULL,
    `assessGameDay` INTEGER NULL,
    `status` ENUM('OPEN', 'FILED', 'ASSESSED', 'ESTIMATED') NOT NULL DEFAULT 'OPEN',
    `figures` JSON NULL,
    `taxCents` BIGINT NOT NULL DEFAULT 0,
    `remindedCount` INTEGER NOT NULL DEFAULT 0,

    INDEX `tax_filings_worldId_status_dueGameDay_idx`(`worldId`, `status`, `dueGameDay`),
    INDEX `tax_filings_worldId_status_assessGameDay_idx`(`worldId`, `status`, `assessGameDay`),
    UNIQUE INDEX `tax_filings_companyId_taxType_year_period_key`(`companyId`, `taxType`, `year`, `period`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tax_liabilities` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `payer` ENUM('COMPANY', 'PRIVATE') NOT NULL,
    `taxType` ENUM('UST_VA', 'UST_JAHR', 'EST', 'KST', 'GEWST') NULL,
    `kind` ENUM('TAX', 'PREPAYMENT', 'SURCHARGE', 'LATE_FEE', 'PENALTY', 'FEE') NOT NULL,
    `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE') NOT NULL DEFAULT 'FINANZAMT',
    `label` VARCHAR(120) NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `paidCents` BIGINT NOT NULL DEFAULT 0,
    `dueGameDay` INTEGER NOT NULL,
    `status` ENUM('OPEN', 'PAID', 'CANCELLED') NOT NULL DEFAULT 'OPEN',
    `surchargeMonths` INTEGER NOT NULL DEFAULT 0,
    `dunningLevel` INTEGER NOT NULL DEFAULT 0,
    `filingId` VARCHAR(191) NULL,
    `taxYear` INTEGER NULL,
    `createdGameDay` INTEGER NOT NULL,
    `paidGameDay` INTEGER NULL,

    INDEX `tax_liabilities_worldId_status_dueGameDay_idx`(`worldId`, `status`, `dueGameDay`),
    INDEX `tax_liabilities_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `bank_transactions` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `account` ENUM('BUSINESS', 'PRIVATE') NOT NULL,
    `gameDay` INTEGER NOT NULL,
    `amountCents` BIGINT NOT NULL,
    `balanceAfterCents` BIGINT NOT NULL,
    `counterparty` VARCHAR(80) NOT NULL,
    `purpose` VARCHAR(160) NOT NULL,
    `category` VARCHAR(30) NOT NULL,

    INDEX `bank_transactions_memberId_account_gameDay_idx`(`memberId`, `account`, `gameDay`),
    INDEX `bank_transactions_worldId_gameDay_idx`(`worldId`, `gameDay`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `company_month_stats` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `year` INTEGER NOT NULL,
    `month` INTEGER NOT NULL,
    `revenueNetCents` BIGINT NOT NULL DEFAULT 0,
    `vatOutCents` BIGINT NOT NULL DEFAULT 0,
    `cogsNetCents` BIGINT NOT NULL DEFAULT 0,
    `vatInCents` BIGINT NOT NULL DEFAULT 0,
    `opexNetCents` BIGINT NOT NULL DEFAULT 0,
    `nonDeductibleCents` BIGINT NOT NULL DEFAULT 0,
    `units` INTEGER NOT NULL DEFAULT 0,
    `demandUnits` INTEGER NOT NULL DEFAULT 0,
    `lostUnits` INTEGER NOT NULL DEFAULT 0,
    `endBalanceCents` BIGINT NOT NULL DEFAULT 0,
    `reputation` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `company_month_stats_companyId_year_month_key`(`companyId`, `year`, `month`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `companies_worldId_status_idx` ON `companies`(`worldId`, `status`);

-- AddForeignKey
ALTER TABLE `companies` ADD CONSTRAINT `companies_ownerMemberId_fkey` FOREIGN KEY (`ownerMemberId`) REFERENCES `world_members`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `authority_cases` ADD CONSTRAINT `authority_cases_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `authority_cases` ADD CONSTRAINT `authority_cases_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `authority_cases` ADD CONSTRAINT `authority_cases_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `letters` ADD CONSTRAINT `letters_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `letters` ADD CONSTRAINT `letters_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `letters` ADD CONSTRAINT `letters_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_filings` ADD CONSTRAINT `tax_filings_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_filings` ADD CONSTRAINT `tax_filings_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_filings` ADD CONSTRAINT `tax_filings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_liabilities` ADD CONSTRAINT `tax_liabilities_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_liabilities` ADD CONSTRAINT `tax_liabilities_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_liabilities` ADD CONSTRAINT `tax_liabilities_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tax_liabilities` ADD CONSTRAINT `tax_liabilities_filingId_fkey` FOREIGN KEY (`filingId`) REFERENCES `tax_filings`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_memberId_fkey` FOREIGN KEY (`memberId`) REFERENCES `world_members`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `bank_transactions` ADD CONSTRAINT `bank_transactions_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `company_month_stats` ADD CONSTRAINT `company_month_stats_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
