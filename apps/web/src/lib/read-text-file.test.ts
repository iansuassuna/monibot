import { describe, expect, test } from 'bun:test'
import { readTextFile } from './read-text-file'

const bytes = (...values: number[]) => new Uint8Array(values)

describe('readTextFile refuses', () => {
  test('a format outside the list, even with readable text', async () => {
    for (const name of ['aula.pdf', 'aula.txt.exe', 'Makefile', 'txt', 'aula.']) {
      expect(await readTextFile(new File(['texto'], name))).toEqual({ ok: false, reason: 'format' })
    }
  })

  test('a file with nothing to index', async () => {
    const bom = bytes(0xef, 0xbb, 0xbf)
    for (const content of ['', ' \n\t\n', bom]) {
      expect(await readTextFile(new File([content], 'a.txt'))).toEqual({
        ok: false,
        reason: 'empty',
      })
    }
  })

  test('Latin-1, whose accents would be indexed broken', async () => {
    const latin1 = bytes(0x4c, 0x61, 0xe7, 0x6f)
    expect(await readTextFile(new File([latin1], 'a.txt'))).toEqual({
      ok: false,
      reason: 'encoding',
    })
  })

  test('UTF-16 without a byte order mark, which is valid UTF-8 full of NULs', async () => {
    const utf16 = bytes(0x6f, 0x00, 0x69, 0x00)
    expect(await readTextFile(new File([utf16], 'a.txt'))).toEqual({
      ok: false,
      reason: 'encoding',
    })
  })

  test('a file that the browser cannot read, such as a folder named like one', async () => {
    const file = new File(['x'], 'pasta.md')
    file.arrayBuffer = () => Promise.reject(new DOMException('gone', 'NotFoundError'))
    expect(await readTextFile(file)).toEqual({ ok: false, reason: 'unreadable' })
  })
})

describe('readTextFile reads', () => {
  test('UTF-8 without its byte order mark and with everything else intact', async () => {
    const file = new File([bytes(0xef, 0xbb, 0xbf), '  Laço\r\n\tfim \n'], 'Aula 1.2 — Laços.MD')
    expect(await readTextFile(file)).toEqual({
      ok: true,
      text: '  Laço\r\n\tfim \n',
      title: 'Aula 1.2 — Laços',
    })
  })
})
