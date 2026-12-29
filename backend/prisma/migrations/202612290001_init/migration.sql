CREATE TYPE "DeviceStatus" AS ENUM ('AVAILABLE', 'IN_USE', 'DISABLED');
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'FINISHED', 'CANCELLED');

CREATE TABLE "Device" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "hourlyRate" INTEGER NOT NULL,
  "status" "DeviceStatus" NOT NULL DEFAULT 'AVAILABLE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Device_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Session" (
  "id" TEXT NOT NULL,
  "deviceId" TEXT NOT NULL,
  "customerName" TEXT,
  "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endedAt" TIMESTAMP(3),
  "hourlyRateSnapshot" INTEGER NOT NULL,
  "durationSeconds" INTEGER,
  "usageAmount" INTEGER,
  "addonsAmount" INTEGER NOT NULL DEFAULT 0,
  "totalAmount" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Addon" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "price" INTEGER NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Addon_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SessionAddon" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT NOT NULL,
  "addonId" TEXT,
  "name" TEXT NOT NULL,
  "unitPrice" INTEGER NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SessionAddon_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Device_name_key" ON "Device"("name");
CREATE UNIQUE INDEX "Addon_name_key" ON "Addon"("name");
CREATE INDEX "Session_deviceId_status_idx" ON "Session"("deviceId", "status");
CREATE INDEX "Session_startedAt_idx" ON "Session"("startedAt");
CREATE INDEX "SessionAddon_sessionId_idx" ON "SessionAddon"("sessionId");
ALTER TABLE "Session" ADD CONSTRAINT "Session_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "Device"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SessionAddon" ADD CONSTRAINT "SessionAddon_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "Session"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SessionAddon" ADD CONSTRAINT "SessionAddon_addonId_fkey" FOREIGN KEY ("addonId") REFERENCES "Addon"("id") ON DELETE SET NULL ON UPDATE CASCADE;
