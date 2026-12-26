import { expect, mock, spyOn, test } from 'bun:test'
import { TelemetryReporter } from './telemetry-reporter'

mock.module('./env', () => ({
  env: { API_INTERNAL_URL: 'http://localhost', AGENT_SECRET: 'test-only-secret' },
}))
const { sendStudentArrival } = await import('./api-client')

const arrival = { matrixUserId: '@student:example.org', joinedAt: '2026-12-25T12:00:00Z' }

for (const status of [408, 429, 400]) {
  test(`student arrival after HTTP ${status} is ${status === 400 ? 'dropped' : 'retried'}`, async () => {
    const requests = spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status }))
      .mockResolvedValue(Response.json({ success: true, data: { recorded: true } }))
    try {
      const onDropped = mock(() => {})
      const reporter = new TelemetryReporter(sendStudentArrival.bind(null, crypto.randomUUID()), {
        retryDelaysMs: [0],
        onDropped,
      })
      reporter.report(arrival)
      await reporter.flush()
      expect(requests).toHaveBeenCalledTimes(status === 400 ? 1 : 2)
      expect(onDropped).toHaveBeenCalledTimes(status === 400 ? 1 : 0)
      expect(reporter.pending).toBe(0)
    } finally {
      requests.mockRestore()
    }
  })
}
