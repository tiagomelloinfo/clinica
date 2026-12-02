-- CreateEnum
CREATE TYPE "AccessResource" AS ENUM ('ANAMNESIS', 'CLINICAL_HISTORY', 'CONSULTATION_RECORD');

-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'PATIENT';

-- AlterTable
ALTER TABLE "Patient" ADD COLUMN     "consentAt" TIMESTAMP(3),
ADD COLUMN     "consentRecordedById" TEXT,
ADD COLUMN     "consentRevokedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AccessLog" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "resource" "AccessResource" NOT NULL,
    "userId" TEXT,
    "userName" TEXT NOT NULL,
    "userRole" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessLog_clinicId_patientId_createdAt_idx" ON "AccessLog"("clinicId", "patientId", "createdAt");

-- CreateIndex
CREATE INDEX "AccessLog_userId_createdAt_idx" ON "AccessLog"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AccessLog" ADD CONSTRAINT "AccessLog_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessLog" ADD CONSTRAINT "AccessLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
