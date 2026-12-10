ALTER TABLE "ExportJob"
  ADD COLUMN "resolvedDesign" JSONB,
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "finishedAt" TIMESTAMP(3),
  ADD COLUMN "outputKey" TEXT,
  ADD COLUMN "outputSize" INTEGER,
  ADD COLUMN "errorCode" TEXT,
  ADD COLUMN "errorMessage" TEXT;
