DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "WorkspaceMembership"
    WHERE "role" = 'OWNER'
    GROUP BY "workspaceId" HAVING COUNT(*) > 1
  ) OR EXISTS (
    SELECT 1 FROM "Workspace" w
    WHERE NOT EXISTS (
      SELECT 1 FROM "WorkspaceMembership" m
      WHERE m."workspaceId" = w."id"
        AND m."userId" = w."ownerId"
        AND m."role" = 'OWNER'
    )
  ) THEN
    RAISE EXCEPTION 'Existing workspaces have invalid owner memberships';
  END IF;
END $$;

CREATE UNIQUE INDEX "WorkspaceMembership_one_owner_idx"
ON "WorkspaceMembership" ("workspaceId") WHERE "role" = 'OWNER';
