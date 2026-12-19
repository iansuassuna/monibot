import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { initializeLogger, log } from '@livekit/agents'
import { redactSdkTranscripts, SDK_TRANSCRIPT_FIELDS } from './sdk-log-redaction'

const written: string[] = []
const originalWrite = process.stdout.write.bind(process.stdout)

beforeEach(() => {
  written.length = 0
  process.stdout.write = ((chunk: string | Uint8Array) => {
    written.push(String(chunk))
    return true
  }) as typeof process.stdout.write
  initializeLogger({ pretty: false, level: 'info' })
})

/** What a job process does when a session starts (`job_proc_lazy_main`): a new process-wide logger. */
function startJobLikeTheSdk() {
  const processLogger = log().child({ pid: 1 })
  Reflect.set(
    globalThis,
    Symbol.for('@livekit/agents:logger'),
    processLogger.child({ jobID: 'AJ_test' })
  )
}

afterEach(() => {
  process.stdout.write = originalWrite
})

describe('redactSdkTranscripts', () => {
  test('hides what the student said and what MoniBot answered, keeps the rest', () => {
    startJobLikeTheSdk()
    redactSdkTranscripts()
    log().info(
      { 'lk.pii.new_transcript': 'minha dúvida secreta', transcriptConfidence: 0 },
      'starting preemptive generation'
    )
    const output = written.join('')
    expect(output).toContain('starting preemptive generation')
    expect(output).toContain('transcriptConfidence')
    expect(output).not.toContain('minha dúvida secreta')
  })

  // The SDK replaces its logger when a job starts: applied any earlier, the redaction is lost.
  test('covers the session loggers created after the job started', () => {
    startJobLikeTheSdk()
    redactSdkTranscripts()
    log()
      .child({ room_id: 'RM_test' })
      .warn({ 'lk.pii.user_input': 'resposta do aluno' }, 'skipping user input')
    const output = written.join('')
    expect(output).toContain('AJ_test')
    expect(output).not.toContain('resposta do aluno')
  })

  // An SDK upgrade that logs a new `lk.pii.*` field must fail here instead of leaking it.
  test('knows every transcript field the installed SDK logs', () => {
    const dist = join(dirname(require.resolve('@livekit/agents')), '.')
    const found = new Set<string>()
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) walk(path)
        else if (entry.name.endsWith('.js'))
          for (const match of readFileSync(path, 'utf8').matchAll(/['"](lk\.pii\.[\w.]+)['"]/g))
            if (match[1]) found.add(match[1])
      }
    }
    walk(dist)
    expect(found.size).toBeGreaterThan(0)
    expect([...found].filter((field) => !SDK_TRANSCRIPT_FIELDS.includes(field))).toEqual([])
  })
})
