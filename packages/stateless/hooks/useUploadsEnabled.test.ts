import { describe, expect, test } from 'vitest'

import { getUploadAvailability } from './useUploadsEnabled'

const auth = { type: 'pfpk' as const, audience: 'dao.example.com' }
const logIn = () => {}

describe('getUploadAvailability', () => {
  test('setting off: available whether or not a wallet is connected', () => {
    expect(
      getUploadAvailability({ enabled: true }, { loggedIn: false, logIn })
    ).toEqual({ state: 'available' })
    expect(
      getUploadAvailability({ enabled: true }, { loggedIn: true, logIn })
    ).toEqual({ state: 'available' })
  })

  test('setting on and logged out: login required, with the login action', () => {
    expect(
      getUploadAvailability({ enabled: true, auth }, { loggedIn: false, logIn })
    ).toEqual({ state: 'loginRequired', logIn })
  })

  test('setting on and logged in: available', () => {
    expect(
      getUploadAvailability({ enabled: true, auth }, { loggedIn: true, logIn })
    ).toEqual({ state: 'available' })
  })

  test('storage not configured: disabled, even when a login is also required', () => {
    expect(
      getUploadAvailability({ enabled: false }, { loggedIn: true })
    ).toEqual({ state: 'disabled' })
    expect(
      getUploadAvailability({ enabled: false, auth }, { loggedIn: false })
    ).toEqual({ state: 'disabled' })
  })
})
