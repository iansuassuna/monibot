import { describe, expect, test } from 'bun:test'
import {
  type AudioInputDevice,
  type AudioLevelReading,
  classifyMicrophoneError,
  computeAudioLevelFromSamples,
  createAudioLevelMeter,
  createPreviewStreamController,
  describeMicrophoneStatus,
  MIN_DBFS,
  normalizeAudioInputDevices,
  resolvePreferredAudioDeviceLabel,
  rmsToAudioLevel,
} from './use-microphone-preview'

describe('classifyMicrophoneError', () => {
  test('maps NotAllowedError and SecurityError to denied with pt-BR browser permission guidance', () => {
    const notAllowed = classifyMicrophoneError(
      new DOMException('Permission dismissed', 'NotAllowedError')
    )
    expect(notAllowed.status).toBe('denied')
    expect(notAllowed.message).toContain('Permissão')

    const security = classifyMicrophoneError(new DOMException('Blocked origin', 'SecurityError'))
    expect(security.status).toBe('denied')
  })

  test('maps NotFoundError and OverconstrainedError to no-device', () => {
    expect(
      classifyMicrophoneError(new DOMException('Requested device not found', 'NotFoundError'))
        .status
    ).toBe('no-device')
    expect(
      classifyMicrophoneError(new DOMException('Constraint mismatch', 'OverconstrainedError'))
        .status
    ).toBe('no-device')
  })

  test('maps NotReadableError and AbortError to busy (device locked by OS or another app)', () => {
    const busy = classifyMicrophoneError(
      new DOMException('Could not start audio source', 'NotReadableError')
    )
    expect(busy.status).toBe('busy')
    expect(busy.message.length).toBeGreaterThan(10)

    expect(classifyMicrophoneError(new DOMException('Hardware timeout', 'AbortError')).status).toBe(
      'busy'
    )
  })

  test('maps TypeError or unknown failures cleanly without leaking stack traces', () => {
    expect(classifyMicrophoneError(new TypeError('Invalid constraints')).status).toBe('error')
    expect(classifyMicrophoneError('unexpected').status).toBe('error')
    expect(describeMicrophoneStatus('unsupported')).toContain('navegador')
  })
})

describe('rmsToAudioLevel and computeAudioLevelFromSamples', () => {
  test('clamps silence, zero, negative and non-finite RMS to -60 dB and 0% without NaN or Infinity', () => {
    expect(rmsToAudioLevel(0)).toEqual({ levelDb: MIN_DBFS, levelPercent: 0 })
    expect(rmsToAudioLevel(-0.5)).toEqual({ levelDb: MIN_DBFS, levelPercent: 0 })
    expect(rmsToAudioLevel(Number.NaN)).toEqual({ levelDb: MIN_DBFS, levelPercent: 0 })
    expect(rmsToAudioLevel(Number.POSITIVE_INFINITY)).toEqual({
      levelDb: 0,
      levelPercent: 100,
    })

    const silentFrame = new Float32Array(128)
    expect(computeAudioLevelFromSamples(silentFrame)).toEqual({
      levelDb: MIN_DBFS,
      levelPercent: 0,
    })
    expect(computeAudioLevelFromSamples(new Float32Array(0))).toEqual({
      levelDb: MIN_DBFS,
      levelPercent: 0,
    })
  })

  test('maps speech-level RMS and full-scale signal proportionally into [-60..0] dB and [0..100]%', () => {
    // RMS = 0.1 -> 20 * log10(0.1) = -20 dBFS -> (-20 - -60) / 60 = 67%
    const speech = rmsToAudioLevel(0.1)
    expect(speech.levelDb).toBe(-20)
    expect(speech.levelPercent).toBe(67)
    expect(Number.isFinite(speech.levelDb)).toBe(true)
    expect(Number.isFinite(speech.levelPercent)).toBe(true)

    // Full scale (RMS >= 1) clamps at 0 dB / 100%
    expect(rmsToAudioLevel(1)).toEqual({ levelDb: 0, levelPercent: 100 })
    expect(rmsToAudioLevel(1.8)).toEqual({ levelDb: 0, levelPercent: 100 })

    // Alternating +/- 0.1 samples yield exact RMS 0.1
    const samples = new Float32Array(64)
    for (let i = 0; i < samples.length; i += 1) {
      samples[i] = i % 2 === 0 ? 0.1 : -0.1
    }
    const measured = computeAudioLevelFromSamples(samples)
    expect(measured.levelDb).toBe(-20)
    expect(measured.levelPercent).toBe(67)
  })
})

describe('normalizeAudioInputDevices and resolvePreferredAudioDeviceLabel', () => {
  const sampleDevices: readonly AudioInputDevice[] = [
    {
      deviceId: 'default',
      label: 'Microfone padrão — Áudio interno (Estéreo)',
      rawLabel: 'Microfone padrão — Áudio interno (Estéreo)',
    },
    {
      deviceId: 'usb-headset-1',
      label: 'Headset USB Logitech H390',
      rawLabel: '  Headset USB Logitech H390  ',
    },
    {
      deviceId: 'unlabeled-mic-2',
      label: 'Microfone 3',
      rawLabel: '   ',
    },
  ]

  test('filters only audioinput devices and assigns deterministic fallback display labels', () => {
    const normalized = normalizeAudioInputDevices([
      { kind: 'videoinput', deviceId: 'cam-1', label: 'Webcam HD' },
      { kind: 'audioinput', deviceId: 'default', label: '' },
      { kind: 'audioinput', deviceId: 'usb-1', label: 'FIFINE K669 Microphone' },
      { kind: 'audiooutput', deviceId: 'spk-1', label: 'Speakers' },
    ])

    expect(normalized).toEqual([
      { deviceId: 'default', label: 'Microfone padrão do sistema', rawLabel: '' },
      {
        deviceId: 'usb-1',
        label: 'FIFINE K669 Microphone',
        rawLabel: 'FIFINE K669 Microphone',
      },
    ])
  })

  test('returns null when keeping the system default, empty selection, unknown ID, or unlabeled device', () => {
    expect(resolvePreferredAudioDeviceLabel(sampleDevices, '')).toBeNull()
    expect(resolvePreferredAudioDeviceLabel(sampleDevices, 'default')).toBeNull()
    expect(resolvePreferredAudioDeviceLabel(sampleDevices, 'missing-id')).toBeNull()
    expect(resolvePreferredAudioDeviceLabel(sampleDevices, 'unlabeled-mic-2')).toBeNull()
  })

  test('returns exact trimmed MediaDeviceInfo.label when an explicit secondary microphone is chosen', () => {
    expect(resolvePreferredAudioDeviceLabel(sampleDevices, 'usb-headset-1')).toBe(
      'Headset USB Logitech H390'
    )
  })
})

describe('createPreviewStreamController (stopPreview release contract)', () => {
  test('stops every MediaStreamTrack, cancels animation frame, and closes AudioContext idempotently', () => {
    let trackAStops = 0
    let trackBStops = 0
    let contextCloses = 0
    const cancelledFrames: number[] = []

    const controller = createPreviewStreamController((frameId) => {
      cancelledFrames.push(frameId)
    })

    controller.attach({
      tracks: [
        {
          stop: () => {
            trackAStops += 1
          },
        },
        {
          stop: () => {
            trackBStops += 1
          },
        },
      ],
      audioContext: {
        state: 'running',
        close: () => {
          contextCloses += 1
          return Promise.resolve()
        },
      },
      sourceNode: {
        disconnect: () => undefined,
      },
    })
    controller.setFrameId(42)

    expect(controller.isActive()).toBe(true)

    controller.stop()
    expect(controller.isActive()).toBe(false)
    expect(trackAStops).toBe(1)
    expect(trackBStops).toBe(1)
    expect(contextCloses).toBe(1)
    expect(cancelledFrames).toEqual([42])

    // Second call (e.g. stopPreview on join followed by component unmount) is a safe no-op
    controller.stop()
    expect(trackAStops).toBe(1)
    expect(trackBStops).toBe(1)
    expect(contextCloses).toBe(1)
    expect(cancelledFrames).toEqual([42])
  })

  test('releases the previous stream automatically when switching to another microphone', () => {
    let firstTrackStops = 0
    let secondTrackStops = 0
    let closedContexts = 0

    const controller = createPreviewStreamController(() => undefined)

    controller.attach({
      tracks: [
        {
          stop: () => {
            firstTrackStops += 1
          },
        },
      ],
      audioContext: {
        state: 'running',
        close: () => {
          closedContexts += 1
          return Promise.resolve()
        },
      },
    })

    controller.attach({
      tracks: [
        {
          stop: () => {
            secondTrackStops += 1
          },
        },
      ],
      audioContext: {
        state: 'running',
        close: () => {
          closedContexts += 1
          return Promise.resolve()
        },
      },
    })

    expect(firstTrackStops).toBe(1)
    expect(secondTrackStops).toBe(0)
    expect(closedContexts).toBe(1)

    controller.stop()
    expect(secondTrackStops).toBe(1)
    expect(closedContexts).toBe(2)
  })
})

describe('createAudioLevelMeter', () => {
  function createRecorder() {
    const levels: number[] = []
    const readings: AudioLevelReading[] = []
    const meter = createAudioLevelMeter({
      setLevel: (level) => levels.push(level),
      setReading: (reading) => readings.push(reading),
    })
    return { meter, levels, readings }
  }

  const constant = (amplitude: number) => new Float32Array(256).fill(amplitude)
  const idle: AudioLevelReading = { levelDb: MIN_DBFS, levelPercent: 0 }

  test('moves the bars on every frame but keeps the announced value to a few changes a second', () => {
    const { meter, levels, readings } = createRecorder()
    for (let frame = 0; frame < 60; frame += 1) {
      meter.write(constant(frame % 2 === 0 ? 0.1 : 0.01), 5000 + (frame * 1000) / 60)
    }
    expect(levels).toHaveLength(60)
    expect(readings.length).toBeGreaterThanOrEqual(3)
    expect(readings.length).toBeLessThanOrEqual(5)
  })

  test('a sound shorter than the text interval still reaches the text, and only once', () => {
    const { meter, readings } = createRecorder()
    meter.write(constant(0), 1000)
    meter.write(constant(0.1), 1016)
    meter.write(constant(0), 1032)
    meter.write(constant(0), 1250)
    meter.write(constant(0), 1500)
    expect(readings).toEqual([idle, { levelDb: -20, levelPercent: 67 }, idle])
  })

  test('stopping between two text updates still leaves the text idle', () => {
    const { meter, levels, readings } = createRecorder()
    meter.write(constant(0.5), 1000)
    meter.write(constant(0.5), 1016)
    meter.reset()
    expect(levels.at(-1)).toBe(0)
    expect(readings.at(-1)).toEqual(idle)
  })

  test('a device change shows the new microphone at once instead of waiting out the old interval', () => {
    const { meter, readings } = createRecorder()
    meter.write(constant(1), 1000)
    meter.write(constant(1), 1008)
    meter.reset()
    meter.write(constant(0.1), 1016)
    expect(readings).toEqual([
      { levelDb: 0, levelPercent: 100 },
      idle,
      { levelDb: -20, levelPercent: 67 },
    ])
  })

  test('never writes a level outside 0 to 1, or a non-number, for silent, broken or clipped input', () => {
    const { meter, levels, readings } = createRecorder()
    const inputs = [0, Number.NaN, Number.POSITIVE_INFINITY, 1, 3]
    inputs.forEach((amplitude, index) => {
      meter.write(constant(amplitude), 1000 * (index + 1))
    })
    expect(levels).toEqual([0, 0, 1, 1, 1])
    expect(readings.map((reading) => reading.levelDb)).toEqual([MIN_DBFS, MIN_DBFS, 0, 0, 0])
  })
})
