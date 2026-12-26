import { describe, expect, test } from 'bun:test'
import { REPEAT_REQUEST, RepeatRequest } from './repeat-request'

function createRequest() {
  const said: { text: string; interrupted: boolean; finished: boolean }[] = []
  const request = new RepeatRequest((text) => {
    const speech = { text, interrupted: false, finished: false }
    said.push(speech)
    return {
      done: () => speech.finished,
      interrupt: () => {
        speech.interrupted = true
      },
    }
  })
  return { request, said }
}

describe('RepeatRequest', () => {
  test('its words are shown once, even when a noise makes it start again', () => {
    const { request, said } = createRequest()
    request.ask()
    expect(said.map(({ text }) => text)).toEqual([REPEAT_REQUEST])
    expect(request.isCurrent).toBe(true)
    expect(request.takeText()).toBe(REPEAT_REQUEST)
    expect(request.takeText()).toBeUndefined()
  })

  test('an answer that starts afterwards is not taken for it', () => {
    const { request, said } = createRequest()
    request.ask()
    for (const speech of said) speech.finished = true
    expect(request.isCurrent).toBe(false)
    expect(request.takeText()).toBeUndefined()
  })

  test('a student who repeats before being asked to is not asked', () => {
    const { request, said } = createRequest()
    request.ask()
    request.onStudentSpeaking()
    expect(said[0]?.interrupted).toBe(true)
    expect(request.takeText()).toBeUndefined()
  })

  test('talking over it is left to the voice session', () => {
    const { request, said } = createRequest()
    request.ask()
    request.takeText()
    request.onStudentSpeaking()
    expect(said[0]?.interrupted).toBe(false)
  })

  test('a call that is already closing has nobody to ask', () => {
    const request = new RepeatRequest(() => {
      throw new Error('AgentSession is closing, cannot use say()')
    })
    expect(() => request.ask()).not.toThrow()
    expect(request.isCurrent).toBe(false)
  })
})
