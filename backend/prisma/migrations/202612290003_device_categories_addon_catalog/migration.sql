-- Categorize devices while preserving their existing type as the initial category.
CREATE TABLE "DeviceCategory" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "DeviceCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DeviceCategory_name_key" ON "DeviceCategory"("name");
INSERT INTO "DeviceCategory" ("id", "name", "sortOrder", "active", "updatedAt")
SELECT 'legacy-' || md5("type"), "type", 0, true, CURRENT_TIMESTAMP
FROM "Device" GROUP BY "type";
ALTER TABLE "Device" ADD COLUMN "categoryId" TEXT;
UPDATE "Device" d SET "categoryId" = c."id"
FROM "DeviceCategory" c WHERE c."name" = d."type";
CREATE INDEX "Device_categoryId_idx" ON "Device"("categoryId");
ALTER TABLE "Device" ADD CONSTRAINT "Device_categoryId_fkey"
FOREIGN KEY ("categoryId") REFERENCES "DeviceCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Addon" ADD COLUMN "category" TEXT NOT NULL DEFAULT 'سایر';
ALTER TABLE "Addon" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "Addon_category_sortOrder_idx" ON "Addon"("category", "sortOrder");
