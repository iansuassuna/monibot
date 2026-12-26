import {
  EventTimeline,
  type MatrixClient,
  MatrixError,
  type MatrixEvent,
  type StateEvents,
  type TimelineEvents,
} from 'matrix-js-sdk'
import {
  type Capability,
  type IRoomEvent,
  type IRtcLivekitDelegateDelayedLeaveFromWidgetRequestData,
  type IRtcLivekitDelegateDelayedLeaveFromWidgetResponseData,
  type IRtcLivekitGetTokenFromWidgetRequestData,
  type IRtcLivekitGetTokenFromWidgetResponseData,
  type IRtcTransportsResult,
  type ISendDelayedEventDetails,
  type ISendEventDetails,
  type IWidgetApiErrorResponseDataDetails,
  WidgetDriver,
} from 'matrix-widget-api'

// The widget API speaks arbitrary event types; the SDK types them by its known event maps.
type StateEventType = keyof StateEvents
type StateEventContent = StateEvents[StateEventType]
type RoomEventType = keyof TimelineEvents
type RoomEventContent = TimelineEvents[RoomEventType]

const MEMBER_EVENT_TYPE = 'm.rtc.member'

/** Every event type Element Call sends media keys in, the current one and the older one. */
const isCallKeyType = (eventType: string) =>
  eventType === 'm.rtc.encryption_key' || eventType.startsWith('io.element.call.encryption_keys')

interface Recipient {
  userId: string
  deviceId: string
}

interface Presence {
  stickyDurationMs: number
  content: unknown
}

/** The `member` of an `m.rtc.member` content, which comes unchecked from another client. */
function memberOf(content: unknown): { membership?: unknown; device_id?: unknown; id?: unknown } {
  if (typeof content !== 'object' || content === null || !('member' in content)) return {}
  const { member } = content
  return typeof member === 'object' && member !== null ? member : {}
}

const rawEvent = (event: MatrixEvent) => event.getEffectiveEvent() as IRoomEvent

/**
 * Carries out Element Call's widget API requests with the student's Matrix client, for the one
 * room of the session (the iframe is confined to it). Capabilities are approved without a prompt:
 * the page embeds only Element Call, from the configured origin, for this call.
 */
export class ElementCallWidgetDriver extends WidgetDriver {
  /** The student's presence while they are in the call, as Element Call last sent it. */
  private presence?: Presence
  private resending?: Promise<unknown>
  private readonly answeredDevices = new Set<string>()

  constructor(
    private readonly client: MatrixClient,
    private readonly roomId: string
  ) {
    super()
  }

  override async validateCapabilities(requested: Set<Capability>): Promise<Set<Capability>> {
    return requested
  }

  override async sendEvent(
    eventType: string,
    content: unknown,
    stateKey: string | null = null,
    roomId: string | null = null
  ): Promise<ISendEventDetails> {
    const room = roomId ?? this.roomId
    const response =
      stateKey === null
        ? await this.client.sendEvent(
            room,
            null,
            eventType as RoomEventType,
            content as RoomEventContent
          )
        : await this.client.sendStateEvent(
            room,
            eventType as StateEventType,
            content as StateEventContent,
            stateKey
          )
    return { roomId: room, eventId: response.event_id }
  }

  override async sendDelayedEvent(
    delay: number,
    eventType: string,
    content: unknown,
    stateKey: string | null = null,
    roomId: string | null = null
  ): Promise<ISendDelayedEventDetails> {
    const room = roomId ?? this.roomId
    const response =
      stateKey === null
        ? await this.client._unstable_sendDelayedEvent(
            room,
            { delay },
            null,
            eventType as RoomEventType,
            content as RoomEventContent
          )
        : await this.client._unstable_sendDelayedStateEvent(
            room,
            { delay },
            eventType as StateEventType,
            content as StateEventContent,
            stateKey
          )
    return { roomId: room, delayId: response.delay_id }
  }

  /** Refuses any other room. Call it only from `async` methods, where the throw is a rejection. */
  private sessionRoom(roomId: string | null): string {
    if (roomId !== null && roomId !== this.roomId) {
      throw new Error("Sticky events are confined to the session's room")
    }
    return this.roomId
  }

  /** Element Call's presence in `matrix_2_0` mode (MSC4354). */
  override async sendStickyEvent(
    stickyDurationMs: number,
    eventType: string,
    content: unknown,
    roomId: string | null = null
  ): Promise<ISendEventDetails> {
    const room = this.sessionRoom(roomId)
    // Element Call's call notification is sticky too, and it must not ring again.
    if (eventType === MEMBER_EVENT_TYPE) return this.sendPresence({ stickyDurationMs, content })
    const response = await this.client._unstable_sendStickyEvent(
      room,
      stickyDurationMs,
      null,
      eventType as RoomEventType,
      content as RoomEventContent
    )
    return { roomId: room, eventId: response.event_id }
  }

  private async sendPresence(presence: Presence): Promise<ISendEventDetails> {
    const previous = this.presence
    const next = memberOf(presence.content).membership === 'join' ? presence : undefined
    this.presence = next
    try {
      const response = await this.client._unstable_sendStickyEvent(
        this.roomId,
        presence.stickyDurationMs,
        null,
        MEMBER_EVENT_TYPE as RoomEventType,
        presence.content as RoomEventContent
      )
      return { roomId: this.roomId, eventId: response.event_id }
    } catch (error) {
      // A join the homeserver refused must not go out later, from a student who is not in the call.
      if (next && this.presence === next) this.presence = previous
      throw error
    }
  }

  /**
   * Sends the student's presence again when `event` is the presence of a device not seen before: in
   * an encrypted room, a device cannot read what was sent before it existed. Once per device; a
   * failed send is tried again on that device's next presence.
   */
  async answerPresence(event: MatrixEvent): Promise<void> {
    if (event.getType() !== MEMBER_EVENT_TYPE) return
    const { membership, device_id: deviceId, id } = memberOf(event.getContent())
    if (event.getSender() === this.client.getUserId()) {
      // The leave the homeserver publishes by itself, once the student is off LiveKit.
      if (membership === 'leave' && id === memberOf(this.presence?.content).id) {
        this.presence = undefined
      }
      return
    }
    if (membership !== 'join' || typeof deviceId !== 'string') return
    const device = JSON.stringify([event.getSender(), deviceId])
    if (this.answeredDevices.has(device)) return
    this.answeredDevices.add(device)
    // A presence still to be sent will already be encrypted for this device.
    if (!this.presence) return
    const resending = this.sendPresence(this.presence)
    this.resending = resending
    try {
      await resending
    } catch (error) {
      this.answeredDevices.delete(device)
      throw error
    }
  }

  /** The widget API passes the delay first; the SDK takes the sticky duration first. */
  override async sendDelayedStickyEvent(
    delay: number,
    stickyDurationMs: number,
    eventType: string,
    content: unknown,
    roomId: string | null = null
  ): Promise<ISendDelayedEventDetails> {
    const room = this.sessionRoom(roomId)
    const response = await this.client._unstable_sendStickyDelayedEvent(
      room,
      stickyDurationMs,
      { delay },
      null,
      eventType as RoomEventType,
      content as RoomEventContent
    )
    return { roomId: room, delayId: response.delay_id }
  }

  override async cancelScheduledDelayedEvent(delayId: string): Promise<void> {
    await this.client._unstable_cancelScheduledDelayedEvent(delayId)
  }

  override async restartScheduledDelayedEvent(delayId: string): Promise<void> {
    await this.client._unstable_restartScheduledDelayedEvent(delayId)
  }

  /** How Element Call leaves: the only event it schedules is the leave. */
  override async sendScheduledDelayedEvent(delayId: string): Promise<void> {
    this.presence = undefined
    // A presence that reached the server after the leave would put the student back in the call.
    await this.resending?.catch(() => undefined)
    await this.client._unstable_sendScheduledDelayedEvent(delayId)
  }

  /**
   * Encrypted messages need a client with encryption started; without it (the call with a shared
   * password) they are refused, and so are call keys that would go out in the clear.
   */
  override async sendToDevice(
    eventType: string,
    encrypted: boolean,
    contentMap: { [userId: string]: { [deviceId: string]: object } }
  ): Promise<void> {
    if (encrypted) return this.sendEncryptedToDevice(eventType, contentMap)
    if (isCallKeyType(eventType)) throw new Error('Call keys are only sent encrypted')
    const batch = Object.entries(contentMap).flatMap(([userId, devices]) =>
      Object.entries(devices).map(([deviceId, payload]) => ({
        userId,
        deviceId,
        payload: payload as Record<string, unknown>,
      }))
    )
    await this.client.queueToDevice({ eventType, batch })
  }

  /** As Element Web does: recipients of the same content share one request. */
  private async sendEncryptedToDevice(
    eventType: string,
    contentMap: { [userId: string]: { [deviceId: string]: object } }
  ): Promise<void> {
    const crypto = this.client.getCrypto()
    if (!crypto) throw new Error('Encrypted to-device messages are not supported')

    const messages = new Map<string, { payload: object; recipients: Recipient[] }>()
    for (const [userId, devices] of Object.entries(contentMap)) {
      for (const [deviceId, payload] of Object.entries(devices)) {
        // The server expands "*" only for plain messages.
        const deviceIds =
          deviceId === '*'
            ? [...((await crypto.getUserDeviceInfo([userId], true)).get(userId)?.keys() ?? [])]
            : [deviceId]
        const key = JSON.stringify(payload)
        const message = messages.get(key) ?? { payload, recipients: [] }
        message.recipients.push(...deviceIds.map((id) => ({ userId, deviceId: id })))
        messages.set(key, message)
      }
    }
    await Promise.all(
      Array.from(messages.values(), async ({ payload, recipients }) =>
        this.client.queueToDevice(
          await crypto.encryptToDeviceMessages(
            eventType,
            recipients,
            payload as Record<string, unknown>
          )
        )
      )
    )
  }

  private liveState(roomId: string) {
    if (roomId !== this.roomId) return undefined
    return this.client.getRoom(roomId)?.getLiveTimeline().getState(EventTimeline.FORWARDS)
  }

  override async readRoomState(
    roomId: string,
    eventType: string,
    stateKey: string | undefined
  ): Promise<IRoomEvent[]> {
    const state = this.liveState(roomId)
    if (!state) return []
    if (stateKey === undefined) return state.getStateEvents(eventType).map(rawEvent)
    const event = state.getStateEvents(eventType, stateKey)
    return event ? [rawEvent(event)] : []
  }

  override async readStateEvents(
    eventType: string,
    stateKey: string | undefined,
    limit: number,
    roomIds: string[] | null = null
  ): Promise<IRoomEvent[]> {
    if (roomIds && !roomIds.includes(this.roomId)) return []
    return (await this.readRoomState(this.roomId, eventType, stateKey)).slice(0, limit)
  }

  override async readRoomTimeline(
    roomId: string,
    eventType: string,
    msgtype: string | undefined,
    stateKey: string | undefined,
    limit: number
  ): Promise<IRoomEvent[]> {
    if (roomId !== this.roomId) return []
    const events = this.client.getRoom(roomId)?.getLiveTimeline().getEvents() ?? []
    return events
      .filter(
        (event) =>
          event.getType() === eventType &&
          (msgtype === undefined || event.getContent().msgtype === msgtype) &&
          (stateKey === undefined || event.getStateKey() === stateKey)
      )
      .slice(-limit)
      .reverse()
      .map(rawEvent)
  }

  /**
   * What `ClientWidgetApi` pushes every time Element Call loads; later events arrive through the
   * host's feed. The remaining lifetime is recomputed: Element Call counts it from the moment it
   * gets the event, so the synced value would keep a participant who is gone after a reload.
   */
  override async readStickyEvents(roomId: string): Promise<IRoomEvent[]> {
    if (roomId !== this.roomId) return []
    const now = Date.now()
    return Array.from(this.client.getRoom(roomId)?._unstable_getStickyEvents() ?? [], (event) => {
      const raw = rawEvent(event)
      const ttl = Math.max(0, event.unstableStickyExpiresAt - now)
      return { ...raw, unsigned: { ...raw.unsigned, msc4354_sticky_duration_ttl_ms: ttl } }
    })
  }

  /** The homeserver's LiveKit. A transport with `url` makes Element Call ask it for the token too. */
  override async getRtcTransports(): Promise<IRtcTransportsResult> {
    return { rtc_transports: await this.client.getRTCTransports() }
  }

  override async getRtcLivekitToken(
    data: IRtcLivekitGetTokenFromWidgetRequestData
  ): Promise<IRtcLivekitGetTokenFromWidgetResponseData> {
    return { ...(await this.client.getLivekitToken(data)) }
  }

  /** The server sends the leave once the student is off LiveKit, even if the tab closed. */
  override async delegateRtcLivekitDelayedLeave(
    data: IRtcLivekitDelegateDelayedLeaveFromWidgetRequestData
  ): Promise<IRtcLivekitDelegateDelayedLeaveFromWidgetResponseData> {
    return { ...(await this.client.delegateDelayedLeave(data)) }
  }

  /** Relays the homeserver's error code, which Element Call reads to tell what went wrong. */
  override processError(error: unknown): IWidgetApiErrorResponseDataDetails | undefined {
    return error instanceof MatrixError
      ? { matrix_api_error: error.asWidgetApiErrorData() }
      : undefined
  }
}
