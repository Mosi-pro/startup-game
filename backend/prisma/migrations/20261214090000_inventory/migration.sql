-- AlterTable
ALTER TABLE `worlds` ADD COLUMN `autoSlowdown` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `inventories` (
    `id` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `stockUnits` INTEGER NOT NULL DEFAULT 0,
    `stockValueCents` BIGINT NOT NULL DEFAULT 0,
    `quality` INTEGER NOT NULL DEFAULT 70,
    `autoReorder` BOOLEAN NOT NULL DEFAULT true,
    `reorderPoint` INTEGER NOT NULL DEFAULT 0,
    `reorderQty` INTEGER NOT NULL DEFAULT 0,
    `supplierKey` VARCHAR(8) NOT NULL DEFAULT 'S1',
    `stockoutUnitsMonth` INTEGER NOT NULL DEFAULT 0,
    `lastCountYear` INTEGER NULL,
    `createdGameDay` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `inventories_companyId_key`(`companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` VARCHAR(191) NOT NULL,
    `worldId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `supplierKey` VARCHAR(8) NOT NULL,
    `supplierName` VARCHAR(80) NOT NULL,
    `units` INTEGER NOT NULL,
    `deliveredUnits` INTEGER NOT NULL DEFAULT 0,
    `unitCostCents` BIGINT NOT NULL,
    `netCents` BIGINT NOT NULL,
    `vatCents` BIGINT NOT NULL,
    `status` VARCHAR(12) NOT NULL DEFAULT 'ORDERED',
    `auto` BOOLEAN NOT NULL DEFAULT false,
    `prepaid` BOOLEAN NOT NULL DEFAULT false,
    `orderedGameDay` INTEGER NOT NULL,
    `expectedGameDay` INTEGER NOT NULL,
    `arrivalGameDay` INTEGER NOT NULL,
    `deliveredGameDay` INTEGER NULL,
    `dueGameDay` INTEGER NULL,
    `paidGameDay` INTEGER NULL,
    `dunningLevel` INTEGER NOT NULL DEFAULT 0,
    `quality` INTEGER NOT NULL DEFAULT 70,
    `note` VARCHAR(200) NULL,

    INDEX `purchase_orders_companyId_status_idx`(`companyId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `inventories` ADD CONSTRAINT `inventories_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

