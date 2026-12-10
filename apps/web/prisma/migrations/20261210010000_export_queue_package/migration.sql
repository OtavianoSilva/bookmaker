ALTER TABLE "ExportJob"
  ADD COLUMN "contentHash" TEXT,
  ADD COLUMN "packageKey" TEXT;

CREATE TABLE "ExportQueueGate" (
  "id" INTEGER NOT NULL,
  "runningJobId" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ExportQueueGate_pkey" PRIMARY KEY ("id")
);

INSERT INTO "ExportQueueGate" ("id", "runningJobId") VALUES (1, NULL);
