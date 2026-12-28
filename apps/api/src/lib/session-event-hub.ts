import { createLogger } from '@monibot/logger'
import {
  AGENT_PRESENCE_HEARTBEAT_MS,
  type AgentPresenceState,
  type AgentSpeechEvent,
  type AgentStateEvent,
  type SessionEvent,
  type SessionSnapshot,
  type StudentSpeechEvent,
} from '@monibot/types'

const logger = createLogger('SessionEventHub')

type LiveEvent = Exclude<SessionEvent, { type: 'snapshot' }>

/** The part of the snapshot that the database holds. */
export type SessionRecord = Pick<SessionSnapshot, 'status' | 'studentJoinedAt'>

interface LiveSession {
  listeners: Set<(event: LiveEvent) => void>
  agentState: SessionSnapshot['agentState']
  /** Set while MoniBot is present; fires when its reports stop. */
  presenceTimer: ReturnType<typeof setTimeout> | undefined
  /** When MoniBot last arrived. */
  agentJoinedAt: number | undefined
}

/** Whether the session's stream closes after this event. */
export function isLastSessionEvent(event: SessionEvent): boolean {
  return event.type === 'ended' || (event.type === 'snapshot' && event.data.status === 'ended')
}

/**
 * Live events of each session, and the state that a page connecting later needs. Kept in memory:
 * the API runs as a single process. A session has an entry only while MoniBot is present or
 * someone watches it, so reports that arrive after its end leave nothing behind.
 */
export class SessionEventHub {
  readonly #sessions = new Map<string, LiveSession>()

  constructor(private readonly presenceTtlMs: number) {}

  /** Sessions held in memory. */
  get size(): number {
    return this.#sessions.size
  }

  /**
   * Delivers a snapshot and then the session's events, up to the last one. Events published while
   * `loadRecord` runs are delivered after the snapshot. Returns the function that stops watching.
   */
  async watch(
    sessionId: string,
    loadRecord: () => Promise<SessionRecord>,
    deliver: (event: SessionEvent) => void
  ): Promise<() => void> {
    const session = this.#open(sessionId)
    // Read together with the subscription, so no change is both in the snapshot and an event.
    const live = {
      agentPresent: session.presenceTimer !== undefined,
      agentState: session.agentState,
    }
    let pending: LiveEvent[] | undefined = []
    let studentJoined = false

    const stop = () => {
      session.listeners.delete(listener)
      this.#releaseIfIdle(sessionId, session)
    }
    const send = (event: SessionEvent) => {
      if (event.type === 'student-joined') {
        // Every student who joins, and every replayed membership, is published.
        if (studentJoined) return
        studentJoined = true
      }
      if (isLastSessionEvent(event)) stop()
      deliver(event)
    }
    const listener = (event: LiveEvent) => {
      if (pending) pending.push(event)
      else send(event)
    }
    session.listeners.add(listener)

    try {
      const record = await loadRecord()
      studentJoined = record.studentJoinedAt !== null
      const queued = pending
      pending = undefined
      send({ type: 'snapshot', data: { ...record, ...live } })
      if (record.status !== 'ended') for (const event of queued) send(event)
    } catch (error) {
      stop()
      throw error
    }
    return stop
  }

  /** Whether MoniBot is in the call, by its worker's reports. */
  isAgentPresent(sessionId: string): boolean {
    return this.#sessions.get(sessionId)?.presenceTimer !== undefined
  }

  /**
   * When MoniBot last arrived (epoch ms), even if he has left since. Forgotten once nobody follows
   * the session.
   */
  agentJoinedAt(sessionId: string): number | undefined {
    return this.#sessions.get(sessionId)?.agentJoinedAt
  }

  /** Whether some page is following the session, in the call or waiting for MoniBot to open it. */
  isWatched(sessionId: string): boolean {
    return (this.#sessions.get(sessionId)?.listeners.size ?? 0) > 0
  }

  /** Returns how many watchers the event reached. */
  publishAgentState(sessionId: string, event: AgentStateEvent): number {
    const session = this.#sessions.get(sessionId)
    if (!session) return 0
    if (!session.agentState || event.at >= session.agentState.at) {
      session.agentState = { state: event.state, at: event.at }
    }
    return this.#publish(session, { type: 'agent-state', data: event })
  }

  /** Returns how many watchers the words reached. A page that connects later waits for the next. */
  publishAgentSpeech(sessionId: string, event: AgentSpeechEvent): number {
    const session = this.#sessions.get(sessionId)
    return session ? this.#publish(session, { type: 'agent-speech', data: event }) : 0
  }

  /** Returns how many watchers the student's words reached. Nothing of them is kept either. */
  publishStudentSpeech(sessionId: string, event: StudentSpeechEvent): number {
    const session = this.#sessions.get(sessionId)
    return session ? this.#publish(session, { type: 'student-speech', data: event }) : 0
  }

  /** Records a presence report; watchers only hear of it when MoniBot arrives or leaves. */
  reportAgentPresence(sessionId: string, state: AgentPresenceState): void {
    if (state === 'left') {
      this.#agentLeft(sessionId)
      return
    }
    const session = this.#open(sessionId)
    const arrived = session.presenceTimer === undefined
    // Not a heartbeat: one of an agent on his way out may come after the next was called.
    if (state === 'joined') session.agentJoinedAt = Date.now()
    clearTimeout(session.presenceTimer)
    session.presenceTimer = setTimeout(() => this.#agentLeft(sessionId), this.presenceTtlMs)
    if (arrived) this.#publish(session, { type: 'agent-presence', data: { present: true } })
  }

  publishStudentJoined(sessionId: string, joinedAt: Date): void {
    const session = this.#sessions.get(sessionId)
    if (!session) return
    this.#publish(session, {
      type: 'student-joined',
      data: { joinedAt: joinedAt.toISOString() },
    })
  }

  /** Tells the watchers that the session ended and forgets it. */
  publishEnded(sessionId: string): void {
    const session = this.#sessions.get(sessionId)
    if (!session) return
    clearTimeout(session.presenceTimer)
    this.#sessions.delete(sessionId)
    this.#publish(session, { type: 'ended', data: { status: 'ended' } })
  }

  #agentLeft(sessionId: string): void {
    const session = this.#sessions.get(sessionId)
    if (!session) return
    session.agentState = null
    if (session.presenceTimer === undefined) return
    clearTimeout(session.presenceTimer)
    session.presenceTimer = undefined
    this.#publish(session, { type: 'agent-presence', data: { present: false } })
    this.#releaseIfIdle(sessionId, session)
  }

  #open(sessionId: string): LiveSession {
    const existing = this.#sessions.get(sessionId)
    if (existing) return existing
    const session: LiveSession = {
      listeners: new Set(),
      agentState: null,
      presenceTimer: undefined,
      agentJoinedAt: undefined,
    }
    this.#sessions.set(sessionId, session)
    return session
  }

  #releaseIfIdle(sessionId: string, session: LiveSession): void {
    const idle = session.listeners.size === 0 && session.presenceTimer === undefined
    // An ended session's entry may already have been replaced by a new one.
    if (idle && this.#sessions.get(sessionId) === session) this.#sessions.delete(sessionId)
  }

  #publish(session: LiveSession, event: LiveEvent): number {
    const listeners = [...session.listeners]
    for (const listener of listeners) {
      try {
        listener(event)
      } catch (error) {
        logger.error('A session event watcher failed', { type: event.type, error })
      }
    }
    return listeners.length
  }
}

/** The API's hub. MoniBot counts as gone after missing three heartbeats. */
export const sessionEventHub = new SessionEventHub(3 * AGENT_PRESENCE_HEARTBEAT_MS)
