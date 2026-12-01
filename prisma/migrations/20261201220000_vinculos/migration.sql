-- Contas passam a ser independentes de clínica; o acesso a uma clínica é feito por vínculo (Membership).

CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'ACTIVE', 'INACTIVE');

CREATE TABLE "Membership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "clinicId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "attends" BOOLEAN NOT NULL DEFAULT false,
    "status" "MembershipStatus" NOT NULL DEFAULT 'ACTIVE',
    "invitedById" TEXT,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "User" ADD COLUMN "bio" TEXT,
ADD COLUMN "isProfessional" BOOLEAN NOT NULL DEFAULT false;

-- Migra os dados existentes: cada usuário vira um vínculo com a clínica em que estava
INSERT INTO "Membership" ("id", "userId", "clinicId", "role", "status", "acceptedAt", "createdAt", "updatedAt")
SELECT 'mig_' || "id", "id", "clinicId", "role",
       CASE WHEN "active" THEN 'ACTIVE'::"MembershipStatus" ELSE 'INACTIVE'::"MembershipStatus" END,
       "createdAt", "createdAt", CURRENT_TIMESTAMP
FROM "User";

UPDATE "User" SET "isProfessional" = true WHERE "role" = 'PROFESSIONAL';
UPDATE "User" SET "active" = true;

ALTER TABLE "User" DROP CONSTRAINT "User_clinicId_fkey";
DROP INDEX "User_clinicId_role_idx";
ALTER TABLE "User" DROP COLUMN "clinicId", DROP COLUMN "role";

CREATE INDEX "Membership_clinicId_role_status_idx" ON "Membership"("clinicId", "role", "status");
CREATE UNIQUE INDEX "Membership_userId_clinicId_key" ON "Membership"("userId", "clinicId");
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_clinicId_fkey" FOREIGN KEY ("clinicId") REFERENCES "Clinic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
