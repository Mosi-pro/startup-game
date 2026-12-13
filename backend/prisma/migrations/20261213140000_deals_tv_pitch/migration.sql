-- AlterTable
ALTER TABLE `companies` ADD COLUMN `demandBoostBp` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `demandBoostDays` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `demandBoostStartDay` INTEGER NULL,
    ADD COLUMN `investorDemandBp` INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE `customer_deals` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `customerKind` VARCHAR(20) NOT NULL,
    `customerName` VARCHAR(100) NOT NULL,
    `contactName` VARCHAR(80) NOT NULL,
    `description` VARCHAR(400) NOT NULL,
    `units` INTEGER NOT NULL,
    `rating` VARCHAR(1) NOT NULL,
    `creditChecked` BOOLEAN NOT NULL DEFAULT false,
    `budgetUnitCents` BIGINT NOT NULL,
    `customerOfferUnitCents` BIGINT NOT NULL,
    `wantedPaymentDays` INTEGER NOT NULL,
    `maxDeliveryDays` INTEGER NOT NULL,
    `patience` INTEGER NOT NULL,
    `mood` INTEGER NOT NULL DEFAULT 100,
    `round` INTEGER NOT NULL DEFAULT 0,
    `status` ENUM('OPEN', 'DECLINED', 'LOST', 'EXPIRED', 'ACTIVE', 'INVOICED', 'PAID', 'DEFAULTED') NOT NULL DEFAULT 'OPEN',
    `agreedUnitCents` BIGINT NULL,
    `agreedPaymentDays` INTEGER NULL,
    `agreedDeliveryDays` INTEGER NULL,
    `deliveredUnits` INTEGER NOT NULL DEFAULT 0,
    `createdGameDay` INTEGER NOT NULL,
    `expiresGameDay` INTEGER NOT NULL,
    `startedGameDay` INTEGER NULL,
    `deliveryDueGameDay` INTEGER NULL,
    `invoicedGameDay` INTEGER NULL,
    `paymentDueGameDay` INTEGER NULL,
    `payGameDay` INTEGER NULL,
    `paidGameDay` INTEGER NULL,
    `invoiceNetCents` BIGINT NULL,
    `invoiceVatCents` BIGINT NULL,
    `penaltyCents` BIGINT NOT NULL DEFAULT 0,
    `log` JSON NOT NULL,
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `customer_deals_companyId_status_idx`(`companyId`, `status`),
    INDEX `customer_deals_worldId_status_idx`(`worldId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `tv_pitches` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `status` ENUM('APPLIED', 'REJECTED', 'INVITED', 'IN_SHOW', 'NO_DEAL', 'DUE_DILIGENCE', 'DEAL_CLOSED', 'DEAL_FAILED', 'MISSED') NOT NULL DEFAULT 'APPLIED',
    `appliedGameDay` INTEGER NOT NULL,
    `decisionGameDay` INTEGER NOT NULL,
    `recordingGameDay` INTEGER NULL,
    `broadcastGameDay` INTEGER NULL,
    `broadcastDone` BOOLEAN NOT NULL DEFAULT false,
    `ddEndGameDay` INTEGER NULL,
    `askCents` BIGINT NULL,
    `askStakeBp` INTEGER NULL,
    `metrics` JSON NULL,
    `questions` JSON NULL,
    `offers` JSON NULL,
    `hype` INTEGER NOT NULL DEFAULT 0,
    `dealInvestorKey` VARCHAR(40) NULL,
    `dealAmountCents` BIGINT NULL,
    `dealStakeBp` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `tv_pitches_companyId_status_idx`(`companyId`, `status`),
    INDEX `tv_pitches_worldId_status_idx`(`worldId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `customer_deals` ADD CONSTRAINT `customer_deals_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `customer_deals` ADD CONSTRAINT `customer_deals_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tv_pitches` ADD CONSTRAINT `tv_pitches_worldId_fkey` FOREIGN KEY (`worldId`) REFERENCES `worlds`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `tv_pitches` ADD CONSTRAINT `tv_pitches_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

