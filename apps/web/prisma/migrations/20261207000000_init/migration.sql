CREATE TYPE "SectionType" AS ENUM ('TITLE_PAGE', 'COPYRIGHT', 'DEDICATION', 'EPIGRAPH', 'TABLE_OF_CONTENTS', 'PART', 'CHAPTER', 'SECTION', 'EPILOGUE', 'ACKNOWLEDGMENTS', 'ABOUT_AUTHOR', 'APPENDIX');
CREATE TYPE "ExportStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');

CREATE TABLE "User" (
  "id" TEXT NOT NULL, "email" TEXT NOT NULL, "displayName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Book" (
  "id" TEXT NOT NULL, "ownerId" TEXT NOT NULL, "title" TEXT NOT NULL, "subtitle" TEXT,
  "author" TEXT NOT NULL, "description" TEXT, "language" TEXT NOT NULL DEFAULT 'pt-BR',
  "coverPath" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Book_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BookSection" (
  "id" TEXT NOT NULL, "bookId" TEXT NOT NULL, "type" "SectionType" NOT NULL,
  "title" TEXT NOT NULL, "position" INTEGER NOT NULL, "content" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BookSection_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "Asset" (
  "id" TEXT NOT NULL, "bookId" TEXT NOT NULL, "filename" TEXT NOT NULL, "mimeType" TEXT NOT NULL,
  "path" TEXT NOT NULL, "altText" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "BookDesign" (
  "id" TEXT NOT NULL, "bookId" TEXT NOT NULL, "themeId" TEXT NOT NULL DEFAULT 'classic-novel',
  "trimSize" TEXT NOT NULL DEFAULT 'A5', "printProfile" TEXT NOT NULL DEFAULT 'digital',
  "customOptions" JSONB NOT NULL DEFAULT '{}', "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "BookDesign_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ManuscriptSnapshot" (
  "id" TEXT NOT NULL, "bookId" TEXT NOT NULL, "revision" INTEGER NOT NULL,
  "content" JSONB NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ManuscriptSnapshot_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ExportJob" (
  "id" TEXT NOT NULL, "bookId" TEXT NOT NULL, "status" "ExportStatus" NOT NULL DEFAULT 'QUEUED',
  "format" TEXT NOT NULL DEFAULT 'pdf', "themeId" TEXT NOT NULL, "trimSize" TEXT NOT NULL,
  "revision" INTEGER, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completedAt" TIMESTAMP(3), "outputPath" TEXT, "errorLog" TEXT,
  CONSTRAINT "ExportJob_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "Book_ownerId_updatedAt_idx" ON "Book"("ownerId", "updatedAt");
CREATE UNIQUE INDEX "BookSection_bookId_position_key" ON "BookSection"("bookId", "position");
CREATE INDEX "BookSection_bookId_type_idx" ON "BookSection"("bookId", "type");
CREATE INDEX "Asset_bookId_idx" ON "Asset"("bookId");
CREATE UNIQUE INDEX "BookDesign_bookId_key" ON "BookDesign"("bookId");
CREATE UNIQUE INDEX "ManuscriptSnapshot_bookId_revision_key" ON "ManuscriptSnapshot"("bookId", "revision");
CREATE INDEX "ManuscriptSnapshot_bookId_createdAt_idx" ON "ManuscriptSnapshot"("bookId", "createdAt");
CREATE INDEX "ExportJob_bookId_createdAt_idx" ON "ExportJob"("bookId", "createdAt");
ALTER TABLE "Book" ADD CONSTRAINT "Book_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookSection" ADD CONSTRAINT "BookSection_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookDesign" ADD CONSTRAINT "BookDesign_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ManuscriptSnapshot" ADD CONSTRAINT "ManuscriptSnapshot_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExportJob" ADD CONSTRAINT "ExportJob_bookId_fkey" FOREIGN KEY ("bookId") REFERENCES "Book"("id") ON DELETE CASCADE ON UPDATE CASCADE;
