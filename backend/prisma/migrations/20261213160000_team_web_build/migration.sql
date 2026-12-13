-- AlterTable
ALTER TABLE `authority_cases` MODIFY `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE', 'ARBEITSAGENTUR', 'BERUFSGENOSSENSCHAFT', 'BAUAMT') NOT NULL;

-- AlterTable
ALTER TABLE `companies` ADD COLUMN `bgRegistered` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `capacityBonusBp` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `employerNumber` VARCHAR(12) NULL,
    ADD COLUMN `premisesDepositCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `premisesKind` VARCHAR(12) NOT NULL DEFAULT 'HOMEOFFICE',
    ADD COLUMN `premisesLocationBp` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `premisesName` VARCHAR(120) NULL,
    ADD COLUMN `premisesRentCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `premisesSinceDay` INTEGER NULL,
    ADD COLUMN `premisesSqm` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `premisesVat` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `workplacesBonus` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `company_month_stats` ADD COLUMN `onlineOrders` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `onlineRevenueNetCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `personnelCents` BIGINT NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `letters` MODIFY `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE', 'ARBEITSAGENTUR', 'BERUFSGENOSSENSCHAFT', 'BAUAMT') NULL;

-- AlterTable
ALTER TABLE `tax_filings` MODIFY `taxType` ENUM('UST_VA', 'UST_JAHR', 'EST', 'KST', 'GEWST', 'LOHNSTEUER') NOT NULL;

-- AlterTable
ALTER TABLE `tax_liabilities` MODIFY `taxType` ENUM('UST_VA', 'UST_JAHR', 'EST', 'KST', 'GEWST', 'LOHNSTEUER') NULL,
    MODIFY `authority` ENUM('GEWERBEAMT', 'FINANZAMT', 'NOTAR', 'HANDELSREGISTER', 'TRANSPARENZREGISTER', 'IHK', 'BANK', 'KRANKENKASSE', 'ARBEITSAGENTUR', 'BERUFSGENOSSENSCHAFT', 'BAUAMT') NOT NULL DEFAULT 'FINANZAMT';

-- CreateTable
CREATE TABLE `job_postings` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `contract` VARCHAR(12) NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `channel` VARCHAR(20) NOT NULL,
    `salaryCents` BIGINT NOT NULL,
    `status` ENUM('OPEN', 'CLOSED') NOT NULL DEFAULT 'OPEN',
    `createdGameDay` INTEGER NOT NULL,
    `closesGameDay` INTEGER NOT NULL,
    `applicantsCount` INTEGER NOT NULL DEFAULT 0,

    INDEX `job_postings_worldId_status_idx`(`worldId`, `status`),
    INDEX `job_postings_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `applicants` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `postingId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `age` INTEGER NOT NULL,
    `degree` VARCHAR(80) NOT NULL,
    `experienceYears` INTEGER NOT NULL,
    `skill` INTEGER NOT NULL,
    `trait` VARCHAR(20) NOT NULL,
    `salaryWishCents` BIGINT NOT NULL,
    `noticeDays` INTEGER NOT NULL,
    `estLow` INTEGER NOT NULL,
    `estHigh` INTEGER NOT NULL,
    `interviewed` BOOLEAN NOT NULL DEFAULT false,
    `wishKnown` BOOLEAN NOT NULL DEFAULT false,
    `notes` JSON NULL,
    `offerSalaryCents` BIGINT NULL,
    `offerContract` VARCHAR(12) NULL,
    `counterCents` BIGINT NULL,
    `offerRound` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('NEW', 'INTERVIEWED', 'OFFERED', 'HIRED', 'REJECTED', 'WITHDRAWN') NOT NULL DEFAULT 'NEW',
    `appliedGameDay` INTEGER NOT NULL,
    `expiresGameDay` INTEGER NOT NULL,
    `log` JSON NULL,

    INDEX `applicants_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `employees` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `name` VARCHAR(80) NOT NULL,
    `age` INTEGER NOT NULL,
    `role` VARCHAR(20) NOT NULL,
    `contract` VARCHAR(12) NOT NULL,
    `skill` INTEGER NOT NULL,
    `trait` VARCHAR(20) NOT NULL,
    `salaryCents` BIGINT NOT NULL,
    `morale` INTEGER NOT NULL DEFAULT 70,
    `status` ENUM('UPCOMING', 'ACTIVE', 'NOTICE', 'LEFT') NOT NULL DEFAULT 'UPCOMING',
    `hiredGameDay` INTEGER NOT NULL,
    `startGameDay` INTEGER NOT NULL,
    `probationEndGameDay` INTEGER NOT NULL,
    `endGameDay` INTEGER NULL,
    `leaveReason` VARCHAR(160) NULL,
    `sickUntilGameDay` INTEGER NULL,
    `sickDaysYear` INTEGER NOT NULL DEFAULT 0,
    `lastRaiseGameDay` INTEGER NULL,

    INDEX `employees_companyId_status_idx`(`companyId`, `status`),
    INDEX `employees_worldId_status_idx`(`worldId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `websites` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `config` JSON NOT NULL,
    `hosting` VARCHAR(12) NOT NULL DEFAULT 'START',
    `domain` VARCHAR(60) NULL,
    `published` BOOLEAN NOT NULL DEFAULT false,
    `publishedGameDay` INTEGER NULL,
    `score` INTEGER NOT NULL DEFAULT 0,
    `visitsMonth` INTEGER NOT NULL DEFAULT 0,
    `ordersMonth` INTEGER NOT NULL DEFAULT 0,
    `returnsMonth` INTEGER NOT NULL DEFAULT 0,
    `revenueMonthCents` BIGINT NOT NULL DEFAULT 0,
    `lastAbmahnungGameDay` INTEGER NULL,
    `abmahnungen` INTEGER NOT NULL DEFAULT 0,
    `updatedGameDay` INTEGER NOT NULL,

    UNIQUE INDEX `websites_companyId_key`(`companyId`),
    INDEX `websites_worldId_published_idx`(`worldId`, `published`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `construction_projects` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `type` VARCHAR(20) NOT NULL,
    `size` INTEGER NOT NULL,
    `standard` INTEGER NOT NULL,
    `title` VARCHAR(120) NOT NULL,
    `status` ENUM('QUOTING', 'PERMIT', 'BUILDING', 'ACCEPTANCE', 'DEFECTS', 'DONE', 'CANCELLED') NOT NULL DEFAULT 'QUOTING',
    `referenceCostCents` BIGINT NOT NULL,
    `contractNetCents` BIGINT NOT NULL DEFAULT 0,
    `paidNetCents` BIGINT NOT NULL DEFAULT 0,
    `paymentsDone` INTEGER NOT NULL DEFAULT 0,
    `quoteId` VARCHAR(191) NULL,
    `contractorName` VARCHAR(80) NULL,
    `contractorSeed` VARCHAR(80) NULL,
    `createdGameDay` INTEGER NOT NULL,
    `startGameDay` INTEGER NULL,
    `plannedEndGameDay` INTEGER NULL,
    `finishedGameDay` INTEGER NULL,
    `acceptanceDueGameDay` INTEGER NULL,
    `defects` JSON NULL,
    `minderung` BOOLEAN NOT NULL DEFAULT false,
    `afaMonthlyCents` BIGINT NOT NULL DEFAULT 0,
    `afaMonthsLeft` INTEGER NOT NULL DEFAULT 0,
    `log` JSON NULL,

    INDEX `construction_projects_worldId_status_idx`(`worldId`, `status`),
    INDEX `construction_projects_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `construction_quotes` (
    `id` VARCHAR(191) NOT NULL,
    `projectId` VARCHAR(191) NOT NULL,
    `contractorSeed` VARCHAR(80) NOT NULL,
    `contractorName` VARCHAR(80) NOT NULL,
    `stars` INTEGER NOT NULL,
    `reviews` INTEGER NOT NULL,
    `priceNetCents` BIGINT NOT NULL,
    `durationDays` INTEGER NOT NULL,
    `arrivesGameDay` INTEGER NOT NULL,
    `validUntilGameDay` INTEGER NOT NULL,
    `plan` JSON NOT NULL,
    `warrantyYears` INTEGER NOT NULL,
    `notes` VARCHAR(300) NOT NULL,
    `declined` BOOLEAN NOT NULL DEFAULT false,
    `declineReason` VARCHAR(160) NULL,
    `discountAsked` BOOLEAN NOT NULL DEFAULT false,
    `discountBp` INTEGER NOT NULL DEFAULT 0,
    `status` VARCHAR(12) NOT NULL DEFAULT 'PENDING',

    INDEX `construction_quotes_projectId_idx`(`projectId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `job_postings` ADD CONSTRAINT `job_postings_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `applicants` ADD CONSTRAINT `applicants_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `applicants` ADD CONSTRAINT `applicants_postingId_fkey` FOREIGN KEY (`postingId`) REFERENCES `job_postings`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `employees` ADD CONSTRAINT `employees_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `websites` ADD CONSTRAINT `websites_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `construction_projects` ADD CONSTRAINT `construction_projects_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `construction_quotes` ADD CONSTRAINT `construction_quotes_projectId_fkey` FOREIGN KEY (`projectId`) REFERENCES `construction_projects`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

