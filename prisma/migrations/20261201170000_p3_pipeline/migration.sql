-- pgvector: embeddings of course materials (knowledge_chunks.embedding).
CREATE EXTENSION IF NOT EXISTS vector;

-- AlterTable
ALTER TABLE "generation_jobs" ADD COLUMN     "queueJobId" TEXT,
ADD COLUMN     "runId" TEXT;

-- AlterTable
ALTER TABLE "knowledge_docs" ADD COLUMN     "error" TEXT;

-- AlterTable
ALTER TABLE "manner_profiles" ADD COLUMN     "activatedAt" TIMESTAMP(3),
ADD COLUMN     "confidence" JSONB,
ADD COLUMN     "jobId" TEXT,
ADD COLUMN     "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updatedById" TEXT,
ADD COLUMN     "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" TEXT NOT NULL,
    "docId" TEXT NOT NULL,
    "teacherId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "dimensions" INTEGER NOT NULL,
    "embedding" vector,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "tone" TEXT NOT NULL DEFAULT 'neutral',
    "title" TEXT NOT NULL,
    "body" TEXT,
    "href" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "knowledge_chunks_teacherId_model_idx" ON "knowledge_chunks"("teacherId", "model");

-- CreateIndex
CREATE INDEX "knowledge_chunks_docId_idx" ON "knowledge_chunks"("docId");

-- CreateIndex
CREATE INDEX "notifications_userId_createdAt_idx" ON "notifications"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "generation_jobs_queueJobId_key" ON "generation_jobs"("queueJobId");

-- CreateIndex
CREATE INDEX "generation_jobs_runId_idx" ON "generation_jobs"("runId");

-- CreateIndex
CREATE INDEX "manner_profiles_teacherId_status_idx" ON "manner_profiles"("teacherId", "status");

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_docId_fkey" FOREIGN KEY ("docId") REFERENCES "knowledge_docs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

