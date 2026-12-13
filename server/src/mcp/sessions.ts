export type McpSessionRecord = {
  id: string;
  tokenId: string;
  lastUsed: number;
  close: () => Promise<void>;
};

const sessions = new Map<string, McpSessionRecord>();

/** Idle time and cap. Tests set the environment variables. */
export function mcpSessionLimits(): { idleMs: number; maxSessions: number } {
  const idle = Number(process.env.NERDGRAM_MCP_IDLE_MS);
  const cap = Number(process.env.NERDGRAM_MCP_MAX_SESSIONS);
  return {
    idleMs: Number.isFinite(idle) && idle >= 0 ? idle : 30 * 60 * 1000,
    maxSessions: Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : 32,
  };
}

export function mcpSessionCount(): number {
  return sessions.size;
}

export function sweepMcpSessions(now = Date.now()): void {
  const { idleMs } = mcpSessionLimits();
  for (const [id, session] of sessions) {
    if (now - session.lastUsed >= idleMs) dropMcpSession(id);
  }
}

export function addMcpSession(record: McpSessionRecord): void {
  sessions.set(record.id, record);
}

export function touchMcpSession(id: string): McpSessionRecord | undefined {
  const session = sessions.get(id);
  if (!session) return undefined;
  const { idleMs } = mcpSessionLimits();
  if (Date.now() - session.lastUsed >= idleMs) {
    dropMcpSession(id);
    return undefined;
  }
  session.lastUsed = Date.now();
  return session;
}

export function forgetMcpSession(id: string): void {
  sessions.delete(id);
}

export function dropMcpSession(id: string): void {
  const session = sessions.get(id);
  if (!session) return;
  sessions.delete(id);
  void session.close();
}

export function resetMcpSessionsForTests(): void {
  for (const id of [...sessions.keys()]) dropMcpSession(id);
}

export function closeMcpSessionsForToken(tokenId: string): void {
  for (const [id, session] of sessions) {
    if (session.tokenId === tokenId) dropMcpSession(id);
  }
}
