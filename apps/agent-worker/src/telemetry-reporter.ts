/** The API rejected the turn as invalid; retrying the same payload can never succeed. */
export class TelemetryRejectedError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
    this.name = 'TelemetryRejectedError'
  }
}

interface TelemetryReporterOptions<Turn> {
  retryDelaysMs?: readonly number[]
  onDropped?: (turn: Turn, error: TelemetryRejectedError) => void
  onStillPending?: (turn: Turn, error: unknown) => void
}

const DEFAULT_RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000] as const

/**
 * Uploads turns in order without blocking audio. Transient failures keep the turn buffered for
 * the next flush (each turn and shutdown flushes); a permanent rejection drops that turn — via
 * `onDropped`, never silently — so it cannot block the turns queued behind it.
 */
export class TelemetryReporter<Turn> {
  private readonly buffer: Turn[] = []
  private inFlight: Promise<void> | null = null
  private readonly retryDelaysMs: readonly number[]

  constructor(
    private readonly send: (turn: Turn) => Promise<unknown>,
    private readonly options: TelemetryReporterOptions<Turn> = {}
  ) {
    this.retryDelaysMs = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS
  }

  get pending(): number {
    return this.buffer.length
  }

  report(turn: Turn): void {
    this.buffer.push(turn)
    void this.flush()
  }

  /** Single-flight: concurrent callers share one drain, so no turn is sent twice. */
  flush(): Promise<void> {
    this.inFlight ??= this.drain().finally(() => {
      this.inFlight = null
    })
    return this.inFlight
  }

  private async drain(): Promise<void> {
    while (this.buffer.length > 0) {
      const next = this.buffer[0]
      if (!next) return
      const outcome = await this.sendWithRetry(next)
      if (outcome === 'pending') return
      this.buffer.shift()
    }
  }

  private async sendWithRetry(turn: Turn): Promise<'sent' | 'dropped' | 'pending'> {
    for (let attempt = 0; ; attempt++) {
      try {
        await this.send(turn)
        return 'sent'
      } catch (error) {
        if (error instanceof TelemetryRejectedError) {
          this.options.onDropped?.(turn, error)
          return 'dropped'
        }
        const delay = this.retryDelaysMs[attempt]
        if (delay === undefined) {
          this.options.onStillPending?.(turn, error)
          return 'pending'
        }
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
}
