import { describe, expect, test } from 'bun:test'
import { diffAnswer } from './answer-diff'

const joined = (answer: string, baseline: string) =>
  diffAnswer(answer, baseline)
    .map((segment) => segment.text)
    .join('')

const highlighted = (answer: string, baseline: string) =>
  diffAnswer(answer, baseline)
    .filter((segment) => segment.highlighted)
    .map((segment) => segment.text)

describe('diffAnswer keeps the answer exactly as it came', () => {
  const answers = {
    'indented code block with a blank line':
      'Veja:\n\n```c\nwhile (i < n) {\n    i++;\n\n\tputs("a. b");\n}\n```\nFim.',
    'repeated sentences': 'Tente de novo. Tente de novo. Tente de novo.',
    'spaces at both ends and between sentences': '  Olá!   Tudo bem?  \n\n\n  - item  \n \n',
    'Windows line breaks': 'Um.\r\n\r\n  Dois.\r\n',
    'only white space': ' \n \n',
    empty: '',
  }
  for (const [name, answer] of Object.entries(answers)) {
    test(name, () => {
      expect(joined(answer, '')).toBe(answer)
      expect(joined(answer, answer)).toBe(answer)
      expect(joined(answer, 'Tente de novo. Outra coisa.')).toBe(answer)
    })
  }
})

describe('diffAnswer highlights', () => {
  test('only the sentence that the other answer does not have', () => {
    expect(highlighted('Um laço repete. Veja a Aula 04. Teste.', 'Um laço repete. Teste.')).toEqual(
      ['Veja a Aula 04.']
    )
  })

  test('no indentation or line break around a new line of code', () => {
    expect(highlighted('a;\n    i++;  \nb;', 'a;\nb;')).toEqual(['i++;'])
  })

  test('nothing when only spacing, letter case or position changed', () => {
    expect(highlighted('Teste.\n\nUm  LAÇO repete.', 'Um laço repete. Teste.')).toEqual([])
  })

  test('every copy of a repeated new sentence', () => {
    expect(highlighted('Novo. Novo.', 'Velho.')).toEqual(['Novo.', 'Novo.'])
  })
})
