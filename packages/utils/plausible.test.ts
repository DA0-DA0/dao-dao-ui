import { describe, expect, test } from 'vitest'

import { getPlausibleSettings } from './plausible'

describe('getPlausibleSettings', () => {
  test.each([
    ['https://daodao.zone', 'daodao.zone'],
    ['https://testnet.daodao.zone', 'daodao.zone'],
    ['https://dao.daodao.zone', 'dao.daodao.zone'],
  ])('is on by default for DAO DAO deployment %s', (siteUrl, defaultDomain) => {
    expect(
      getPlausibleSettings({ siteUrl, disabled: false, defaultDomain })
    ).toEqual({ domain: defaultDomain, enabled: undefined })
  })

  test.each([
    'https://dao.example.org',
    'https://notdaodao.zone',
    'https://daodao.zone.example.org',
    'https://my-fork.vercel.app',
    '',
    undefined,
  ])('is off by default for other site URL %s', (siteUrl) => {
    expect(
      getPlausibleSettings({
        siteUrl,
        disabled: false,
        defaultDomain: 'daodao.zone',
      })
    ).toEqual({ domain: 'daodao.zone', enabled: false })
  })

  test.each(['https://dao.example.org', 'https://daodao.zone'])(
    'is on with an operator-set domain on %s',
    (siteUrl) => {
      expect(
        getPlausibleSettings({
          siteUrl,
          domain: 'dao.example.org',
          disabled: false,
          defaultDomain: 'daodao.zone',
        })
      ).toEqual({ domain: 'dao.example.org', enabled: undefined })
    }
  )

  test.each(['https://dao.example.org', 'https://daodao.zone'])(
    'is off when set to none on %s',
    (siteUrl) => {
      expect(
        getPlausibleSettings({
          siteUrl,
          domain: 'none',
          disabled: true,
          defaultDomain: 'daodao.zone',
        }).enabled
      ).toBe(false)
    }
  )
})
