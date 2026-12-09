CREATE TYPE "SnapshotKind" AS ENUM ('AUTO', 'MANUAL', 'PRE_DELETE', 'PRE_RESTORE', 'CONFLICT');
ALTER TABLE "ManuscriptSnapshot" ADD COLUMN "kind" "SnapshotKind" NOT NULL DEFAULT 'AUTO';
ALTER TABLE "ManuscriptSnapshot" ADD COLUMN "label" TEXT;
