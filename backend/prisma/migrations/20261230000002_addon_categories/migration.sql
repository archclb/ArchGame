CREATE TABLE "AddonCategory" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AddonCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AddonCategory_name_key" ON "AddonCategory"("name");
INSERT INTO "AddonCategory" ("id", "name", "sortOrder", "active", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "category", 0, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Addon" GROUP BY "category";
