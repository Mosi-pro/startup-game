-- CreateTable
CREATE TABLE "inventories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "stockUnits" INTEGER NOT NULL DEFAULT 0,
    "stockValueCents" BIGINT NOT NULL DEFAULT 0,
    "quality" INTEGER NOT NULL DEFAULT 70,
    "autoReorder" BOOLEAN NOT NULL DEFAULT true,
    "reorderPoint" INTEGER NOT NULL DEFAULT 0,
    "reorderQty" INTEGER NOT NULL DEFAULT 0,
    "supplierKey" TEXT NOT NULL DEFAULT 'S1',
    "stockoutUnitsMonth" INTEGER NOT NULL DEFAULT 0,
    "lastCountYear" INTEGER,
    "createdGameDay" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "inventories_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "worldId" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "supplierKey" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "units" INTEGER NOT NULL,
    "deliveredUnits" INTEGER NOT NULL DEFAULT 0,
    "unitCostCents" BIGINT NOT NULL,
    "netCents" BIGINT NOT NULL,
    "vatCents" BIGINT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ORDERED',
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "prepaid" BOOLEAN NOT NULL DEFAULT false,
    "orderedGameDay" INTEGER NOT NULL,
    "expectedGameDay" INTEGER NOT NULL,
    "arrivalGameDay" INTEGER NOT NULL,
    "deliveredGameDay" INTEGER,
    "dueGameDay" INTEGER,
    "paidGameDay" INTEGER,
    "dunningLevel" INTEGER NOT NULL DEFAULT 0,
    "quality" INTEGER NOT NULL DEFAULT 70,
    "note" TEXT,
    CONSTRAINT "purchase_orders_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "companies" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable
ALTER TABLE "worlds" ADD COLUMN "autoSlowdown" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE UNIQUE INDEX "inventories_companyId_key" ON "inventories"("companyId");

-- CreateIndex
CREATE INDEX "purchase_orders_companyId_status_idx" ON "purchase_orders"("companyId", "status");

