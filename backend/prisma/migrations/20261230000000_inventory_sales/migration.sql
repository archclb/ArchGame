ALTER TABLE "Addon" ADD COLUMN "stock" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Session" ADD COLUMN "discountPercent" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "Sale" (
  "id" TEXT NOT NULL,
  "invoiceId" TEXT NOT NULL,
  "addonId" TEXT,
  "itemName" TEXT NOT NULL,
  "unitPrice" INTEGER NOT NULL,
  "quantity" INTEGER NOT NULL,
  "totalAmount" INTEGER NOT NULL,
  "paymentMethod" TEXT NOT NULL DEFAULT 'CASH',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Sale_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Sale_createdAt_idx" ON "Sale"("createdAt");
CREATE INDEX "Sale_invoiceId_idx" ON "Sale"("invoiceId");
