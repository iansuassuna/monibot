export interface PcmSpeech {
  /** 16-bit mono, little-endian. */
  pcm: Uint8Array
  sampleRate: number
}

/** The form in which every service that transcribes a recording takes it. */
export function wavOf({ pcm, sampleRate }: PcmSpeech): Blob {
  const header = new DataView(new ArrayBuffer(44))
  const write = (offset: number, text: string) => {
    for (const [index, char] of [...text].entries()) {
      header.setUint8(offset + index, char.charCodeAt(0))
    }
  }
  write(0, 'RIFF')
  header.setUint32(4, 36 + pcm.byteLength, true)
  write(8, 'WAVEfmt ')
  header.setUint32(16, 16, true)
  header.setUint16(20, 1, true)
  header.setUint16(22, 1, true)
  header.setUint32(24, sampleRate, true)
  header.setUint32(28, sampleRate * 2, true)
  header.setUint16(32, 2, true)
  header.setUint16(34, 16, true)
  write(36, 'data')
  header.setUint32(40, pcm.byteLength, true)
  return new Blob([header.buffer, new Uint8Array(pcm)], { type: 'audio/wav' })
}
