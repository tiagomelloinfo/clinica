-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('PRESCRIPTION', 'EXAM_REQUEST', 'MEDICAL_CERTIFICATE', 'ATTENDANCE_DECLARATION');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AccessResource" ADD VALUE 'CLINICAL_DOCUMENT';
ALTER TYPE "AccessResource" ADD VALUE 'DATA_EXPORT';

-- AlterEnum
ALTER TYPE "AuditEntity" ADD VALUE 'DOCUMENT';

-- AlterTable
ALTER TABLE "Clinic" ADD COLUMN     "documentSeq" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ClinicalDocument" (
    "id" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "type" "DocumentType" NOT NULL,
    "patientId" TEXT NOT NULL,
    "appointmentId" TEXT,
    "issuedById" TEXT NOT NULL,
    "issuedByName" TEXT NOT NULL,
    "issuedByInfo" TEXT,
    "content" JSONB NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClinicalDocument_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ClinicalDocument_clinicId_patientId_issuedAt_idx" ON "ClinicalDocument"("clinicId", "patientId", "issuedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClinicalDocument_clinicId_number_key" ON "ClinicalDocument"("clinicId", "number");

-- AddForeignKey
ALTER TABLE "ClinicalDocument" ADD CONSTRAINT "ClinicalDocument_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalDocument" ADD CONSTRAINT "ClinicalDocument_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "Patient"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClinicalDocument" ADD CONSTRAINT "ClinicalDocument_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
