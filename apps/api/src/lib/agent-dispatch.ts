import { type AgentDispatchMetadata, agentDispatchMetadataSchema } from '@monibot/types'

function parseDispatchMetadata(metadata: string): AgentDispatchMetadata | undefined {
  try {
    return agentDispatchMetadataSchema.safeParse(JSON.parse(metadata)).data
  } catch {
    return undefined
  }
}

/** Session a LiveKit agent dispatch belongs to, read from the metadata the API attached to it. */
export function dispatchSessionId(metadata: string): string | undefined {
  return parseDispatchMetadata(metadata)?.sessionId
}

/** Whether a dispatch brings in the wanted agent: same session, same account or LiveKit identity. */
export function isSameDispatch(metadata: string, wanted: AgentDispatchMetadata): boolean {
  const existing = parseDispatchMetadata(metadata)
  return (
    existing?.sessionId === wanted.sessionId &&
    existing.participantIdentity === wanted.participantIdentity &&
    existing.callAccountUserId === wanted.callAccountUserId
  )
}

/** `ParticipantInfo_Kind.AGENT` from @livekit/protocol, which livekit-server-sdk does not re-export. */
export const AGENT_PARTICIPANT_KIND = 4

/**
 * Whether the agent a dispatch asks for is among a room's participants. In an encrypted call the
 * worker picks a new identity for each job, and the room belongs to that session alone: any agent
 * there is the one.
 */
export function isAgentInRoom(
  participants: { kind: number; identity: string }[],
  wanted: AgentDispatchMetadata
): boolean {
  return participants.some(
    ({ kind, identity }) =>
      kind === AGENT_PARTICIPANT_KIND &&
      (wanted.callAccountUserId !== undefined || identity === wanted.participantIdentity)
  )
}

/** Time a worker gets between a dispatch and its agent showing up in the room. */
export const DISPATCH_JOIN_GRACE_MS = 20_000

export interface DispatchLiveness {
  /** `AgentDispatchState.createdAt`, Unix nanoseconds. */
  createdAtNs: bigint | undefined
  agentInRoom: boolean
  /** Last arrival of an agent in this session, epoch ms, where known. */
  agentJoinedAtMs?: number
  nowMs: number
}

/**
 * Whether a dispatch no longer has an agent behind it. LiveKit keeps reporting the job as running
 * after its worker restarts, so only the agent's presence in the room proves it is alive. One whose
 * agent came and is gone already has nobody left to wait for.
 */
export function isOrphanedDispatch({
  createdAtNs,
  agentInRoom,
  agentJoinedAtMs,
  nowMs,
}: DispatchLiveness): boolean {
  if (agentInRoom) return false
  if (createdAtNs === undefined) return true
  const createdAtMs = Number(createdAtNs / 1_000_000n)
  if (agentJoinedAtMs !== undefined && agentJoinedAtMs > createdAtMs) return true
  return nowMs - createdAtMs > DISPATCH_JOIN_GRACE_MS
}

/** Dispatches tried for one arrival before giving up (the student can rejoin to try again). */
export const MAX_DISPATCH_ATTEMPTS = 3

export interface ArrivalState {
  agentInRoom: boolean
  /** A student is in the room or, in an encrypted call, on the page that waits for the agent. */
  studentWaiting: boolean
  /** Dispatches made so far for this arrival, starting at 1. */
  attempt: number
}

/**
 * What to do once the join grace period after a dispatch has passed. LiveKit drops a job it
 * could not hand to a worker (and removes the dispatch) without retrying, which would leave the
 * student alone in the call.
 */
export function nextArrivalCheck({
  agentInRoom,
  studentWaiting,
  attempt,
}: ArrivalState): 'arrived' | 'retry' | 'give_up' {
  if (agentInRoom) return 'arrived'
  if (!studentWaiting || attempt >= MAX_DISPATCH_ATTEMPTS) return 'give_up'
  return 'retry'
}
