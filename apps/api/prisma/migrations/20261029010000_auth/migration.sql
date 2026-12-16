ALTER TABLE "User" ADD COLUMN "githubLogin" TEXT;

CREATE UNIQUE INDEX "User_githubLogin_key" ON "User"("githubLogin");

CREATE TABLE "OAuthFlow" (
    "id" UUID NOT NULL,
    "stateHash" TEXT NOT NULL,
    "codeVerifier" TEXT NOT NULL,
    "ticketHash" TEXT,
    "userId" UUID,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "callbackUsedAt" TIMESTAMP(3),
    "redeemedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OAuthFlow_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OAuthFlow_stateHash_key" ON "OAuthFlow"("stateHash");
CREATE UNIQUE INDEX "OAuthFlow_ticketHash_key" ON "OAuthFlow"("ticketHash");
CREATE INDEX "OAuthFlow_expiresAt_idx" ON "OAuthFlow"("expiresAt");

ALTER TABLE "OAuthFlow" ADD CONSTRAINT "OAuthFlow_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
