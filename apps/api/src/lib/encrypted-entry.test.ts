import { expect, mock, test } from 'bun:test'
import { finishEncryptedEntry } from './encrypted-entry'

test('a failed dispatch still cleans up a login completed after teardown', async () => {
  let finish!: (device: { userId: string }) => void
  const login = new Promise<{ userId: string }>((resolve) => {
    finish = resolve
  })
  const remove = mock(async (_userId: string) => {})
  let ended = false
  const entry = finishEncryptedEntry(
    login,
    Promise.reject(new Error('dispatch failed')),
    async () => ended,
    remove
  )
  await Promise.resolve()
  ended = true
  finish({ userId: 'student' })
  await expect(entry).rejects.toMatchObject({ status: 409 })
  expect(remove).toHaveBeenCalledWith('student')
})

test('a failed dispatch in an active session preserves the error and devices', async () => {
  const remove = mock(async () => {})
  const failure = new Error('dispatch failed')
  await expect(
    finishEncryptedEntry(
      Promise.resolve({ userId: 'student' }),
      Promise.reject(failure),
      async () => false,
      remove
    )
  ).rejects.toBe(failure)
  expect(remove).not.toHaveBeenCalled()
})
