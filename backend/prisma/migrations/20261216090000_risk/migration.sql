-- AlterTable
ALTER TABLE `companies` ADD COLUMN `advisorEndDay` INTEGER NULL,
    ADD COLUMN `advisorKey` VARCHAR(4) NULL,
    ADD COLUMN `advisorPackage` VARCHAR(10) NULL,
    ADD COLUMN `advisorSinceDay` INTEGER NULL,
    ADD COLUMN `disruptionBp` INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN `disruptionUntilDay` INTEGER NULL,
    ADD COLUMN `insurancesInit` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `insurances` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(14) NOT NULL,
    `status` VARCHAR(10) NOT NULL DEFAULT 'ACTIVE',
    `deductibleCents` BIGINT NOT NULL DEFAULT 0,
    `sumInsuredCents` BIGINT NOT NULL DEFAULT 0,
    `premiumCents` BIGINT NOT NULL DEFAULT 0,
    `claims` INTEGER NOT NULL DEFAULT 0,
    `missedPayments` INTEGER NOT NULL DEFAULT 0,
    `startedGameDay` INTEGER NOT NULL,
    `endGameDay` INTEGER NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `insurances_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `business_events` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `memberId` VARCHAR(191) NOT NULL,
    `kind` VARCHAR(20) NOT NULL,
    `status` VARCHAR(8) NOT NULL DEFAULT 'OPEN',
    `createdGameDay` INTEGER NOT NULL,
    `deadlineGameDay` INTEGER NOT NULL,
    `choice` VARCHAR(12) NULL,
    `decidedGameDay` INTEGER NULL,
    `damageCents` BIGINT NOT NULL DEFAULT 0,
    `costCents` BIGINT NOT NULL DEFAULT 0,
    `followUpGameDay` INTEGER NULL,
    `claimKind` VARCHAR(14) NULL,
    `claimPayoutCents` BIGINT NOT NULL DEFAULT 0,
    `data` JSON NULL,
    `outcome` VARCHAR(800) NULL,

    INDEX `business_events_companyId_status_idx`(`companyId`, `status`),
    INDEX `business_events_worldId_status_idx`(`worldId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `insurances` ADD CONSTRAINT `insurances_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `business_events` ADD CONSTRAINT `business_events_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

