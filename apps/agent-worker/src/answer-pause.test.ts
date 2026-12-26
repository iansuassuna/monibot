import { describe, expect, test } from 'bun:test'
import { AnswerPause } from './answer-pause'

/** The SDK paused the answer when the student spoke; `sdkResumes` is its timer playing it again. */
function createPause() {
  const output = {
    playing: false,
    pause: () => {
      output.playing = false
    },
    resume: () => {
      output.playing = true
    },
  }
  let played = 0
  const pause = new AnswerPause({
    output: () => output,
    onPlaying: () => {
      played++
    },
  })
  const sdkResumes = () => {
    output.resume()
    pause.onResumed()
  }
  return { pause, output, sdkResumes, playedCount: () => played }
}

describe('AnswerPause', () => {
  test('the answer stays paused while what the student said is being transcribed', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    expect(output.playing).toBe(false)
    expect(pause.isHeld).toBe(true)
    expect(playedCount()).toBe(0)
  })

  test('it was only noise: the answer goes on', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    pause.onPhase('silent')
    expect(output.playing).toBe(true)
    expect(pause.isHeld).toBe(false)
    expect(playedCount()).toBe(1)
  })

  test('it was a question: the answer is left paused for the SDK to cancel', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    pause.onPhase('asked')
    expect(output.playing).toBe(false)
    expect(pause.isHeld).toBe(false)
    expect(playedCount()).toBe(0)
  })

  test('a second noise too short for the SDK to pause on does not let the first one go', () => {
    const { pause, output, sdkResumes } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    expect(output.playing).toBe(false)
    pause.onPhase('silent')
    expect(output.playing).toBe(true)
  })

  test('a fast transcription leaves the SDK in charge', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    pause.onPhase('silent')
    expect(playedCount()).toBe(0)
    sdkResumes()
    expect(output.playing).toBe(true)
    expect(pause.isHeld).toBe(false)
  })

  test('a student who left holds nothing: the next answer plays', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    pause.reset()
    pause.onPhase('silent')
    expect(playedCount()).toBe(0)
    sdkResumes()
    expect(output.playing).toBe(true)
  })

  test('what was said over it was lost: the answer does not go on', () => {
    const { pause, output, sdkResumes, playedCount } = createPause()
    pause.onPhase('speaking')
    pause.onPhase('transcribing')
    sdkResumes()
    pause.onPhase('lost')
    expect(output.playing).toBe(false)
    expect(pause.isHeld).toBe(false)
    expect(playedCount()).toBe(0)
  })
})
