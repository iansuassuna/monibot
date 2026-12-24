import { describe, expect, test } from 'bun:test'
import { toCsv } from './csv'

const cell = (value: string | number | null) => toCsv([{ value }], ['value']).split('\r\n')[1]

describe('toCsv', () => {
  test('what a student wrote never runs as a spreadsheet formula', () => {
    expect(cell('=1+1')).toBe("'=1+1")
    expect(cell('+5')).toBe("'+5")
    expect(cell('-gostei')).toBe("'-gostei")
    expect(cell('@SUM(A1)')).toBe("'@SUM(A1)")
    expect(cell('\t=1+1')).toBe("'\t=1+1")
    expect(cell('=HYPERLINK("https://example.org","ver")')).toBe(
      `"'=HYPERLINK(""https://example.org"",""ver"")"`
    )
  })

  test('numbers and ordinary text stay as they are', () => {
    expect(cell(-0.25)).toBe('-0.25')
    expect(cell('a = b')).toBe('a = b')
    expect(cell(null)).toBe('')
  })
})
