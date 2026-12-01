import * as Sentry from '@sentry/nextjs'
import { describe, expect, test, vi } from 'vitest'

import { CommonError, isTransientRpcError, processError } from './error'

vi.mock('@sentry/nextjs', () => ({
  captureException: vi.fn(),
}))

describe('processError', () => {
  test('a 429 becomes the readable rate-limit message and is not sent to Sentry', () => {
    expect(processError(new Error('Bad status on response: 429'))).toBe(
      CommonError.RateLimited
    )
    expect(Sentry.captureException).not.toHaveBeenCalled()
  })

  test('other statuses keep their existing messages', () => {
    expect(
      processError(new Error('Bad status on response: 503'), {
        forceCapture: false,
      })
    ).toBe(CommonError.Network)
    expect(
      processError(new Error('Bad status on response: 403'), {
        forceCapture: false,
      })
    ).toBe(CommonError.GetClientFailed)
  })
})

describe('isTransientRpcError', () => {
  test.each([
    'Bad status on response: 429',
    'Bad status on response: 502',
    'Bad status on response: 503',
    'Bad status on response: 504',
    'Failed to fetch',
    'fetch failed',
    'Load failed',
    'connect ECONNREFUSED 127.0.0.1:26657',
    'connect ETIMEDOUT 1.2.3.4:443',
    'RPC request timed out after 30000 ms',
  ])('%s is transient', (message) => {
    expect(isTransientRpcError(new Error(message))).toBe(true)
  })

  test.each([
    'Bad status on response: 400',
    'Bad status on response: 403',
    'Bad status on response: 500',
    '{"code":-32603,"message":"Internal error","data":"height 1 is not available, lowest height is 100"}',
    'Query failed with (6): rpc error: code = Unknown desc = not found',
  ])('%s is not transient', (message) => {
    expect(isTransientRpcError(new Error(message))).toBe(false)
  })

  test('a value that is not an Error is not transient', () => {
    expect(isTransientRpcError('Bad status on response: 429')).toBe(false)
    expect(isTransientRpcError(undefined)).toBe(false)
  })
})
