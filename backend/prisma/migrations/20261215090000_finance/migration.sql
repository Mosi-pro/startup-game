-- AlterTable
ALTER TABLE `companies` ADD COLUMN `illiquidSinceDay` INTEGER NULL,
    ADD COLUMN `insolvencyNotice` INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE `founder_savings` ADD COLUMN `schufaNegative` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `loans` ADD COLUMN `answers` JSON NULL,
    ADD COLUMN `arrearsCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `collateralCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `decisionGameDay` INTEGER NULL,
    ADD COLUMN `graceMonths` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `interviewGameDay` INTEGER NULL,
    ADD COLUMN `kind` VARCHAR(12) NOT NULL DEFAULT 'BANK',
    ADD COLUMN `missedPayments` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `offerValidUntil` INTEGER NULL,
    ADD COLUMN `paidMonths` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `personalGuarantee` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `planProfitCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `purpose` VARCHAR(16) NOT NULL DEFAULT 'INVESTITION',
    ADD COLUMN `rating` VARCHAR(24) NULL,
    ADD COLUMN `reasons` JSON NULL,
    ADD COLUMN `rejectReason` VARCHAR(300) NULL,
    ADD COLUMN `requestedCents` BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN `requestedGameDay` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `score` INTEGER NULL,
    ADD COLUMN `terminatedGameDay` INTEGER NULL,
    MODIFY `status` ENUM('REQUESTED', 'INTERVIEW', 'OFFERED', 'ACTIVE', 'REPAID', 'DEFAULTED', 'REJECTED', 'DECLINED', 'TERMINATED') NOT NULL DEFAULT 'REQUESTED';

-- CreateTable
CREATE TABLE `grants` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `program` VARCHAR(20) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'APPLIED',
    `measure` VARCHAR(20) NULL,
    `plannedCents` BIGINT NOT NULL DEFAULT 0,
    `spentCents` BIGINT NOT NULL DEFAULT 0,
    `grantCents` BIGINT NOT NULL DEFAULT 0,
    `paidCents` BIGINT NOT NULL DEFAULT 0,
    `reclaimedCents` BIGINT NOT NULL DEFAULT 0,
    `planProfitCents` BIGINT NOT NULL DEFAULT 0,
    `appliedGameDay` INTEGER NOT NULL,
    `decisionGameDay` INTEGER NULL,
    `deadlineGameDay` INTEGER NULL,
    `implementedGameDay` INTEGER NULL,
    `proofGameDay` INTEGER NULL,
    `paidMonths` INTEGER NOT NULL DEFAULT 0,
    `bindingUntilDay` INTEGER NULL,
    `note` VARCHAR(400) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `grants_worldId_status_idx`(`worldId`, `status`),
    INDEX `grants_companyId_idx`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `insolvency_cases` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(16) NOT NULL DEFAULT 'PRELIMINARY',
    `filedBy` VARCHAR(10) NOT NULL,
    `filedGameDay` INTEGER NOT NULL,
    `administrator` VARCHAR(80) NOT NULL,
    `reportGameDay` INTEGER NOT NULL,
    `openedGameDay` INTEGER NULL,
    `planDeadlineGameDay` INTEGER NULL,
    `voteGameDay` INTEGER NULL,
    `closedGameDay` INTEGER NULL,
    `debtsCents` BIGINT NOT NULL DEFAULT 0,
    `massCents` BIGINT NOT NULL DEFAULT 0,
    `costsCents` BIGINT NOT NULL DEFAULT 0,
    `quotaBp` INTEGER NOT NULL DEFAULT 0,
    `planContributionCents` BIGINT NOT NULL DEFAULT 0,
    `planQuotaBp` INTEGER NOT NULL DEFAULT 0,
    `delayedDays` INTEGER NOT NULL DEFAULT 0,
    `note` VARCHAR(600) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `insolvency_cases_worldId_status_idx`(`worldId`, `status`),
    INDEX `insolvency_cases_companyId_idx`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `loans_companyId_status_idx` ON `loans`(`companyId`, `status`);

-- AddForeignKey
ALTER TABLE `grants` ADD CONSTRAINT `grants_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `insolvency_cases` ADD CONSTRAINT `insolvency_cases_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

