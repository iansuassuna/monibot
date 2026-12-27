'use client'

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react'

export type MicrophonePreviewStatus =
  | 'idle'
  | 'requesting'
  | 'granted'
  | 'denied'
  | 'no-device'
  | 'busy'
  | 'unsupported'
  | 'error'

export interface AudioInputDevice {
  deviceId: string
  label: string
  rawLabel: string
}

export interface AudioLevelReading {
  levelDb: number
  levelPercent: number
}

export interface AudioLevelSink {
  /** Drives the bars: `0..1`, called on every sampled frame. */
  setLevel: (level: number) => void
  /** Drives the text and the accessible value: called a few times a second. */
  setReading: (reading: AudioLevelReading) => void
}

export interface AudioLevelMeter {
  write: (samples: Float32Array, timestampMs: number) => void
  reset: () => void
}

export interface StoppableTrackLike {
  stop: () => void
}

export interface ClosableAudioContextLike {
  state: string
  close: () => Promise<void>
}

export interface DisconnectableNodeLike {
  disconnect: () => void
}

export interface PreviewStreamResources {
  tracks: readonly StoppableTrackLike[]
  audioContext: ClosableAudioContextLike | null
  sourceNode?: DisconnectableNodeLike | null
}

export interface PreviewStreamController {
  attach: (resources: PreviewStreamResources) => void
  setFrameId: (frameId: number | null) => void
  stop: () => void
  isActive: () => boolean
}

export interface UseMicrophonePreviewResult {
  status: MicrophonePreviewStatus
  errorMessage: string | null
  devices: readonly AudioInputDevice[]
  selectedDeviceId: string
  preferredAudioDeviceLabel: string | null
  /** Element with the `progressbar` role: receives `--audio-level` and `aria-valuenow`. */
  meterRef: RefObject<HTMLDivElement | null>
  levelTextRef: RefObject<HTMLSpanElement | null>
  isPreviewActive: boolean
  startPreview: (deviceIdOverride?: string) => Promise<void>
  selectDevice: (deviceId: string) => Promise<void>
  stopPreview: () => void
}

export const MIN_DBFS = -60

const IDLE_READING: AudioLevelReading = { levelDb: MIN_DBFS, levelPercent: 0 }
const READING_INTERVAL_MS = 250

/**
 * Classifies a browser media error (`DOMException` or generic error) into a discrete
 * microphone status and a clear Portuguese guidance message for students.
 */
export function classifyMicrophoneError(error: unknown): {
  status: Exclude<MicrophonePreviewStatus, 'idle' | 'requesting' | 'granted'>
  message: string
} {
  const name = getErrorName(error)

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return {
      status: 'denied',
      message: describeMicrophoneStatus('denied'),
    }
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return {
      status: 'no-device',
      message: describeMicrophoneStatus('no-device'),
    }
  }

  if (name === 'NotReadableError' || name === 'TrackStartError' || name === 'AbortError') {
    return {
      status: 'busy',
      message: describeMicrophoneStatus('busy'),
    }
  }

  return {
    status: 'error',
    message: describeMicrophoneStatus('error'),
  }
}

/** Returns user-facing Portuguese guidance for non-nominal microphone states. */
export function describeMicrophoneStatus(
  status: Exclude<MicrophonePreviewStatus, 'idle' | 'requesting' | 'granted'>
): string {
  switch (status) {
    case 'denied':
      return 'Permissão do microfone bloqueada no navegador. Libere o acesso ao microfone no ícone ao lado da barra de endereço e tente novamente.'
    case 'no-device':
      return 'Nenhum microfone foi encontrado. Conecte um fone ou microfone ao computador e clique em testar novamente.'
    case 'busy':
      return 'O microfone parece estar em uso por outro aplicativo ou bloqueado pelo sistema. Feche outros programas de áudio e tente novamente.'
    case 'unsupported':
      return 'Este navegador não disponibiliza verificação prévia de áudio. Use um navegador atualizado com HTTPS ou localhost.'
    case 'error':
      return 'Não foi possível iniciar o teste do microfone agora. Verifique as permissões de áudio e tente novamente.'
  }
}

/**
 * Converts a linear RMS amplitude (`0..1`) into integer dBFS (`[-60..0]`) and a
 * clamped percentage (`[0..100]`) safe against zero, negative, `NaN`, or `Infinity`.
 */
export function rmsToAudioLevel(rms: number): AudioLevelReading {
  if (Number.isNaN(rms) || rms <= 0) {
    return IDLE_READING
  }
  if (!Number.isFinite(rms) || rms >= 1) {
    return { levelDb: 0, levelPercent: 100 }
  }

  const rawDb = 20 * Math.log10(rms)
  if (!Number.isFinite(rawDb) || rawDb <= MIN_DBFS) {
    return IDLE_READING
  }

  const clampedDb = Math.min(0, Math.max(MIN_DBFS, rawDb))
  const normalizedPercent = ((clampedDb - MIN_DBFS) / Math.abs(MIN_DBFS)) * 100

  return {
    levelDb: Math.round(clampedDb),
    levelPercent: Math.min(100, Math.max(0, Math.round(normalizedPercent))),
  }
}

/** Computes RMS amplitude and normalized dBFS/percent level from time-domain PCM samples. */
export function computeAudioLevelFromSamples(samples: Float32Array): AudioLevelReading {
  if (samples.length === 0) {
    return IDLE_READING
  }

  let sumSquares = 0
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i] ?? 0
    sumSquares += sample * sample
  }

  return rmsToAudioLevel(Math.sqrt(sumSquares / samples.length))
}

/**
 * Writes the microphone level straight to a sink instead of React state, so the lobby does not
 * re-render while the student speaks. Each text reading is the loudest since the previous one, or a
 * short sound would light the bars and never reach the text. `reset` returns the sink to idle and
 * lets the next reading through at once.
 */
export function createAudioLevelMeter(sink: AudioLevelSink): AudioLevelMeter {
  let lastReadingMs: number | null = null
  let loudest = IDLE_READING

  return {
    write: (samples, timestampMs) => {
      const reading = computeAudioLevelFromSamples(samples)
      sink.setLevel(reading.levelPercent / 100)
      if (reading.levelPercent > loudest.levelPercent) loudest = reading
      if (lastReadingMs === null || timestampMs - lastReadingMs >= READING_INTERVAL_MS) {
        lastReadingMs = timestampMs
        sink.setReading(loudest)
        loudest = IDLE_READING
      }
    },
    reset: () => {
      lastReadingMs = null
      loudest = IDLE_READING
      sink.setLevel(0)
      sink.setReading(IDLE_READING)
    },
  }
}

/** Filters `MediaDeviceInfo`-compatible items down to `audioinput` entries with safe labels. */
export function normalizeAudioInputDevices(
  rawDevices: readonly Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]
): AudioInputDevice[] {
  const seen = new Set<string>()
  const result: AudioInputDevice[] = []

  for (const item of rawDevices) {
    if (item.kind !== 'audioinput') continue
    const deviceId = item.deviceId || 'default'
    if (seen.has(deviceId)) continue
    seen.add(deviceId)

    const trimmed = item.label.trim()
    const indexNumber = result.length + 1
    const fallbackLabel =
      deviceId === 'default' ? 'Microfone padrão do sistema' : `Microfone ${indexNumber}`

    result.push({
      deviceId,
      label: trimmed.length > 0 ? trimmed : fallbackLabel,
      rawLabel: item.label,
    })
  }

  return result
}

/**
 * Resolves the exact `audioInput` device name expected by Element Call `v0.30.2`
 * (`findDeviceByName` in `CallView.tsx`). Returns `null` whenever the student keeps the
 * system default or when the browser did not expose a non-empty hardware label, avoiding
 * Element Call's silent-mute fallback on unmatched names.
 */
export function resolvePreferredAudioDeviceLabel(
  devices: readonly AudioInputDevice[],
  selectedDeviceId: string
): string | null {
  if (selectedDeviceId === '' || selectedDeviceId === 'default') {
    return null
  }

  const match = devices.find((device) => device.deviceId === selectedDeviceId)
  if (!match) return null

  const exactHardwareLabel = match.rawLabel.trim()
  return exactHardwareLabel.length > 0 ? exactHardwareLabel : null
}

/**
 * Idempotent lifecycle controller for the preview `MediaStream`, `AudioContext`, and
 * animation frame loop so PipeWire/PulseAudio always releases the microphone cleanly
 * before Element Call opens its own WebRTC capture.
 */
export function createPreviewStreamController(
  cancelFrame: (frameId: number) => void = (frameId) => {
    if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(frameId)
    }
  }
): PreviewStreamController {
  let activeResources: PreviewStreamResources | null = null
  let activeFrameId: number | null = null

  const stop = () => {
    if (activeFrameId !== null) {
      const frameToCancel = activeFrameId
      activeFrameId = null
      cancelFrame(frameToCancel)
    }

    const resources = activeResources
    activeResources = null
    if (!resources) return

    if (resources.sourceNode) {
      try {
        resources.sourceNode.disconnect()
      } catch {
        // Ignore already-disconnected audio graph nodes.
      }
    }

    for (const track of resources.tracks) {
      try {
        track.stop()
      } catch {
        // Ensure every remaining track is still stopped.
      }
    }

    if (resources.audioContext && resources.audioContext.state !== 'closed') {
      void resources.audioContext.close().catch(() => undefined)
    }
  }

  return {
    attach: (nextResources) => {
      stop()
      activeResources = nextResources
    },
    setFrameId: (frameId) => {
      activeFrameId = frameId
    },
    stop,
    isActive: () => activeResources !== null,
  }
}

function getErrorName(error: unknown): string {
  if (typeof DOMException !== 'undefined' && error instanceof DOMException) {
    return error.name
  }
  if (error instanceof Error) {
    return error.name
  }
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const candidate = (error as { name: unknown }).name
    if (typeof candidate === 'string') return candidate
  }
  return ''
}

function createBrowserAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  if (typeof window.AudioContext === 'function') {
    return new window.AudioContext()
  }
  const webkitContext = (window as Window & { webkitAudioContext?: typeof AudioContext })
    .webkitAudioContext
  return typeof webkitContext === 'function' ? new webkitContext() : null
}

/**
 * Browser microphone preparation hook for the pre-call lobby: enumerates `audioinput`
 * devices, writes on-demand live input levels to `meterRef` and `levelTextRef`, and provides an
 * idempotent `stopPreview()` release before transitioning into Element Call.
 */
export function useMicrophonePreview(): UseMicrophonePreviewResult {
  const [status, setStatus] = useState<MicrophonePreviewStatus>('idle')
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [devices, setDevices] = useState<readonly AudioInputDevice[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('default')
  const [isPreviewActive, setIsPreviewActive] = useState(false)

  const controllerRef = useRef<PreviewStreamController | null>(null)
  if (controllerRef.current === null) {
    controllerRef.current = createPreviewStreamController()
  }
  const requestGenerationRef = useRef(0)

  const meterRef = useRef<HTMLDivElement | null>(null)
  const levelTextRef = useRef<HTMLSpanElement | null>(null)
  const levelMeterRef = useRef<AudioLevelMeter | null>(null)
  if (levelMeterRef.current === null) {
    levelMeterRef.current = createAudioLevelMeter({
      setLevel: (level) => {
        meterRef.current?.style.setProperty('--audio-level', String(level))
      },
      setReading: ({ levelDb, levelPercent }) => {
        meterRef.current?.setAttribute('aria-valuenow', String(levelPercent))
        if (levelTextRef.current) levelTextRef.current.textContent = `${levelDb} dB`
      },
    })
  }

  const releasePreview = useCallback(() => {
    controllerRef.current?.stop()
    levelMeterRef.current?.reset()
    setIsPreviewActive(false)
  }, [])

  const stopPreview = useCallback(() => {
    requestGenerationRef.current += 1
    releasePreview()
  }, [releasePreview])

  const refreshDevices = useCallback(async (): Promise<AudioInputDevice[]> => {
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.enumerateDevices !== 'function'
    ) {
      return []
    }

    try {
      const enumerated = await navigator.mediaDevices.enumerateDevices()
      const audioInputs = normalizeAudioInputDevices(enumerated)
      setDevices(audioInputs)
      setSelectedDeviceId((previous) => {
        if (audioInputs.length === 0) return 'default'
        if (audioInputs.some((item) => item.deviceId === previous)) return previous
        const defaultEntry = audioInputs.find((item) => item.deviceId === 'default')
        return defaultEntry ? defaultEntry.deviceId : (audioInputs[0]?.deviceId ?? 'default')
      })
      return audioInputs
    } catch {
      return []
    }
  }, [])

  const startPreview = useCallback(
    async (deviceIdOverride?: string) => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        stopPreview()
        setStatus('unsupported')
        setErrorMessage(describeMicrophoneStatus('unsupported'))
        return
      }

      const targetDeviceId = deviceIdOverride ?? selectedDeviceId
      const generation = requestGenerationRef.current + 1
      requestGenerationRef.current = generation

      releasePreview()
      setStatus('requesting')
      setErrorMessage(null)

      const audioConstraints: MediaTrackConstraints | boolean =
        targetDeviceId && targetDeviceId !== 'default'
          ? {
              deviceId: { exact: targetDeviceId },
              echoCancellation: true,
              noiseSuppression: true,
            }
          : {
              echoCancellation: true,
              noiseSuppression: true,
            }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraints,
          video: false,
        })

        if (requestGenerationRef.current !== generation) {
          for (const track of stream.getTracks()) {
            track.stop()
          }
          return
        }

        const audioContext = createBrowserAudioContext()
        if (!audioContext) {
          for (const track of stream.getTracks()) {
            track.stop()
          }
          setStatus('unsupported')
          setErrorMessage(describeMicrophoneStatus('unsupported'))
          return
        }

        if (audioContext.state === 'suspended') {
          await audioContext.resume().catch(() => undefined)
        }

        const analyser = audioContext.createAnalyser()
        analyser.fftSize = 256
        analyser.smoothingTimeConstant = 0.72
        const sourceNode = audioContext.createMediaStreamSource(stream)
        sourceNode.connect(analyser)

        const controller = controllerRef.current
        if (!controller || requestGenerationRef.current !== generation) {
          sourceNode.disconnect()
          for (const track of stream.getTracks()) {
            track.stop()
          }
          void audioContext.close().catch(() => undefined)
          return
        }

        controller.attach({
          tracks: stream.getTracks(),
          audioContext,
          sourceNode,
        })

        const sampleBuffer = new Float32Array(analyser.fftSize)

        const sampleLoop = (timestampMs: number) => {
          if (requestGenerationRef.current !== generation || !controller.isActive()) {
            return
          }

          analyser.getFloatTimeDomainData(sampleBuffer)
          levelMeterRef.current?.write(sampleBuffer, timestampMs)

          const nextFrame = window.requestAnimationFrame(sampleLoop)
          controller.setFrameId(nextFrame)
        }

        const initialFrame = window.requestAnimationFrame(sampleLoop)
        controller.setFrameId(initialFrame)

        const updatedDevices = await refreshDevices()
        if (requestGenerationRef.current !== generation) {
          return
        }

        if (
          targetDeviceId !== 'default' &&
          updatedDevices.some((item) => item.deviceId === targetDeviceId)
        ) {
          setSelectedDeviceId(targetDeviceId)
        } else {
          const activeTrackSettings = stream.getAudioTracks()[0]?.getSettings()
          const detectedId = activeTrackSettings?.deviceId
          if (
            targetDeviceId !== 'default' &&
            detectedId &&
            updatedDevices.some((item) => item.deviceId === detectedId)
          ) {
            setSelectedDeviceId(detectedId)
          }
        }

        setIsPreviewActive(true)
        setStatus('granted')
        setErrorMessage(null)
      } catch (error) {
        if (requestGenerationRef.current !== generation) {
          return
        }
        releasePreview()
        const classified = classifyMicrophoneError(error)
        setStatus(classified.status)
        setErrorMessage(classified.message)
        void refreshDevices()
      }
    },
    [refreshDevices, releasePreview, selectedDeviceId, stopPreview]
  )

  const selectDevice = useCallback(
    async (nextDeviceId: string) => {
      setSelectedDeviceId(nextDeviceId)
      if (isPreviewActive || status === 'granted') {
        await startPreview(nextDeviceId)
      }
    },
    [isPreviewActive, startPreview, status]
  )

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setStatus('unsupported')
      setErrorMessage(describeMicrophoneStatus('unsupported'))
      return
    }

    void refreshDevices()

    const mediaDevices = navigator.mediaDevices
    const handleDeviceChange = () => {
      void refreshDevices()
    }

    if (typeof mediaDevices.addEventListener === 'function') {
      mediaDevices.addEventListener('devicechange', handleDeviceChange)
      return () => {
        mediaDevices.removeEventListener('devicechange', handleDeviceChange)
      }
    }
    return undefined
  }, [refreshDevices])

  useEffect(() => {
    return () => {
      requestGenerationRef.current += 1
      controllerRef.current?.stop()
    }
  }, [])

  const preferredAudioDeviceLabel = useMemo(
    () => resolvePreferredAudioDeviceLabel(devices, selectedDeviceId),
    [devices, selectedDeviceId]
  )

  return {
    status,
    errorMessage,
    devices,
    selectedDeviceId,
    preferredAudioDeviceLabel,
    meterRef,
    levelTextRef,
    isPreviewActive,
    startPreview,
    selectDevice,
    stopPreview,
  }
}
