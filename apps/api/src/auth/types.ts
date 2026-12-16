export type AuthenticatedUser = {
  id: string;
  githubId: string;
  githubLogin: string | null;
  displayName: string;
  avatarUrl: string | null;
};

export type AuthenticatedRequest = {
  headers: { authorization?: string | string[] };
  params: Record<string, string>;
  user?: AuthenticatedUser;
  sessionId?: string;
};
