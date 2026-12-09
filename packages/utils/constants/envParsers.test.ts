import { describe, expect, test } from 'vitest'

import {
  EnvConfigError,
  isDaoDaoHost,
  isEnvDisabled,
  isEnvSet,
  isEnvUrlSet,
  parseChainEndpoints,
  parseChainIdList,
  parseChainIndexers,
  parseEnvPort,
  parseEnvPositiveNumber,
  parseEnvString,
  parseEnvSwitch,
  parseEnvTemplate,
  parseEnvUrl,
  parseIpfsGatewayTemplate,
} from './envParsers'

describe('parseEnvString and isEnvDisabled', () => {
  test('trims and treats empty as unset', () => {
    expect(parseEnvString(undefined)).toBeUndefined()
    expect(parseEnvString('')).toBeUndefined()
    expect(parseEnvString('   ')).toBeUndefined()
    expect(parseEnvString('  abc ')).toBe('abc')
  })

  test('recognizes none case-insensitively', () => {
    expect(isEnvDisabled('none')).toBe(true)
    expect(isEnvDisabled(' NONE ')).toBe(true)
    expect(isEnvDisabled('None')).toBe(true)
    expect(isEnvDisabled('')).toBe(false)
    expect(isEnvDisabled(undefined)).toBe(false)
    expect(isEnvDisabled('nonexistent')).toBe(false)
  })

  test('isEnvSet and isEnvUrlSet', () => {
    expect(isEnvSet('abc')).toBe(true)
    expect(isEnvSet('')).toBe(false)
    expect(isEnvSet('none')).toBe(false)
    expect(isEnvSet(undefined)).toBe(false)
    expect(isEnvUrlSet('https://pfpk.example.com')).toBe(true)
    expect(isEnvUrlSet('pfpk.example.com')).toBe(false)
    expect(isEnvUrlSet('none')).toBe(false)
    expect(isEnvUrlSet(undefined)).toBe(false)
  })
})

describe('isDaoDaoHost', () => {
  test.each([
    'ws.indexer.zone',
    'ws.daodao.zone',
    'indexer.daodao.zone',
    'daodao.zone',
    'indexer.zone',
    'WS.Indexer.Zone',
    ' ws.indexer.zone ',
  ])('%s is DAO DAO', (host) => {
    expect(isDaoDaoHost(host)).toBe(true)
  })

  test.each([
    'ws.example.org',
    'notdaodao.zone',
    'evil-indexer.zone',
    'daodao.zone.example.org',
    '',
  ])('"%s" is not DAO DAO', (host) => {
    expect(isDaoDaoHost(host)).toBe(false)
  })
})

describe('parseEnvUrl', () => {
  const parse = (raw?: string) =>
    parseEnvUrl('X', raw, { default: 'https://default.example' })

  test('defaults when unset or empty', () => {
    expect(parse(undefined)).toBe('https://default.example')
    expect(parse('')).toBe('https://default.example')
    expect(parse('  ')).toBe('https://default.example')
  })

  test('returns undefined for none', () => {
    expect(parse('none')).toBeUndefined()
    expect(parse(' None ')).toBeUndefined()
  })

  test('accepts http(s) URLs, trims and removes trailing slashes', () => {
    expect(parse(' https://indexer.example.com/ ')).toBe(
      'https://indexer.example.com'
    )
    expect(parse('http://localhost:3000//')).toBe('http://localhost:3000')
    expect(parse('https://example.com/api/')).toBe('https://example.com/api')
  })

  test('throws on invalid values', () => {
    expect(() => parse('indexer.example.com')).toThrow(EnvConfigError)
    expect(() => parse('ftp://example.com')).toThrow('Invalid X')
    expect(() => parse('not a url')).toThrow(EnvConfigError)
  })
})

describe('parseIpfsGatewayTemplate', () => {
  const DEFAULT = 'https://ipfs.daodao.zone/ipfs/PATH'
  const parse = (raw?: string) => parseIpfsGatewayTemplate('X', raw, DEFAULT)

  test('defaults when unset or empty', () => {
    expect(parse(undefined)).toBe(DEFAULT)
    expect(parse('')).toBe(DEFAULT)
  })

  test('accepts a template with PATH in the path', () => {
    expect(parse(' https://gw.example.com/ipfs/PATH ')).toBe(
      'https://gw.example.com/ipfs/PATH'
    )
    expect(parse('https://gw.example.com/PATH?token=1')).toBe(
      'https://gw.example.com/PATH?token=1'
    )
  })

  test('turns a base URL into a template', () => {
    expect(parse('https://gw.example.com')).toBe(
      'https://gw.example.com/ipfs/PATH'
    )
    expect(parse('https://gw.example.com/')).toBe(
      'https://gw.example.com/ipfs/PATH'
    )
    expect(parse('https://gw.example.com/ipfs/')).toBe(
      'https://gw.example.com/ipfs/PATH'
    )
    expect(parse('https://gw.example.com/ipfs')).toBe(
      'https://gw.example.com/ipfs/PATH'
    )
  })

  test('throws on invalid values', () => {
    expect(() => parse('none')).toThrow(EnvConfigError)
    expect(() => parse('https://PATH.ipfs.example.com')).toThrow(
      'must be in the URL path'
    )
    expect(() => parse('gw.example.com/ipfs/PATH')).toThrow(EnvConfigError)
    expect(() => parse('gw.example.com')).toThrow(EnvConfigError)
  })
})

describe('parseEnvTemplate', () => {
  const parse = (raw?: string) =>
    parseEnvTemplate('X', raw, {
      default: 'https://img-proxy.daodao.zone/?url=URL',
      placeholder: 'URL',
    })

  test('defaults, none and valid values', () => {
    expect(parse(undefined)).toBe('https://img-proxy.daodao.zone/?url=URL')
    expect(parse('')).toBe('https://img-proxy.daodao.zone/?url=URL')
    expect(parse('none')).toBeUndefined()
    expect(parse(' https://proxy.example.com/?u=URL ')).toBe(
      'https://proxy.example.com/?u=URL'
    )
  })

  test('throws on a missing placeholder or a non-URL', () => {
    expect(() => parse('https://proxy.example.com/')).toThrow(
      'does not contain the URL placeholder'
    )
    expect(() => parse('proxy.example.com/?u=URL')).toThrow(EnvConfigError)
  })
})

describe('parseChainIdList', () => {
  test('splits on commas and whitespace, trims and dedupes', () => {
    expect(parseChainIdList('cosmoshub-4')).toEqual(['cosmoshub-4'])
    expect(parseChainIdList(' cosmoshub-4, osmosis-1 ,,juno-1 ')).toEqual([
      'cosmoshub-4',
      'osmosis-1',
      'juno-1',
    ])
    expect(parseChainIdList('cosmoshub-4 osmosis-1\ncosmoshub-4')).toEqual([
      'cosmoshub-4',
      'osmosis-1',
    ])
  })

  test('empty is unset', () => {
    expect(parseChainIdList(undefined)).toBeUndefined()
    expect(parseChainIdList('')).toBeUndefined()
    expect(parseChainIdList(' , ')).toBeUndefined()
  })
})

describe('parseChainEndpoints', () => {
  test('unset or empty is no overrides', () => {
    expect(parseChainEndpoints('X', undefined)).toEqual({})
    expect(parseChainEndpoints('X', '')).toEqual({})
  })

  test('parses rpc and rest, trims and removes trailing slashes', () => {
    expect(
      parseChainEndpoints(
        'X',
        JSON.stringify({
          'cosmoshub-4': {
            rpc: ' https://rpc.example.com/ ',
            rest: 'https://rest.example.com//',
          },
          'osmosis-1': { rest: 'https://osmo-rest.example.com' },
        })
      )
    ).toEqual({
      'cosmoshub-4': {
        rpc: 'https://rpc.example.com',
        rest: 'https://rest.example.com',
      },
      'osmosis-1': { rest: 'https://osmo-rest.example.com' },
    })
  })

  test('throws on invalid input', () => {
    // Bad JSON.
    expect(() => parseChainEndpoints('X', '{cosmoshub-4:')).toThrow(
      'not valid JSON'
    )
    // Array instead of object.
    expect(() => parseChainEndpoints('X', '[]')).toThrow(EnvConfigError)
    expect(() => parseChainEndpoints('X', '"https://rpc"')).toThrow(
      EnvConfigError
    )
    // Entry is not an object.
    expect(() =>
      parseChainEndpoints('X', '{"cosmoshub-4":"https://rpc.example.com"}')
    ).toThrow(EnvConfigError)
    // Unknown key.
    expect(() =>
      parseChainEndpoints('X', '{"cosmoshub-4":{"grpc":"https://g.example"}}')
    ).toThrow('unknown key "grpc"')
    // Non-string and non-URL endpoints.
    expect(() => parseChainEndpoints('X', '{"cosmoshub-4":{"rpc":1}}')).toThrow(
      EnvConfigError
    )
    expect(() =>
      parseChainEndpoints('X', '{"cosmoshub-4":{"rpc":"rpc.example.com"}}')
    ).toThrow(EnvConfigError)
    // Empty entry.
    expect(() => parseChainEndpoints('X', '{"cosmoshub-4":{}}')).toThrow(
      EnvConfigError
    )
  })
})

describe('parseEnvPositiveNumber', () => {
  test('defaults and valid values', () => {
    expect(parseEnvPositiveNumber('X', undefined, 3)).toBe(3)
    expect(parseEnvPositiveNumber('X', '', 3)).toBe(3)
    expect(parseEnvPositiveNumber('X', ' 10 ', 3)).toBe(10)
    expect(parseEnvPositiveNumber('X', '0.5', 3)).toBe(0.5)
  })

  test('throws on invalid values', () => {
    expect(() => parseEnvPositiveNumber('X', '0', 3)).toThrow(EnvConfigError)
    expect(() => parseEnvPositiveNumber('X', '-1', 3)).toThrow(EnvConfigError)
    expect(() => parseEnvPositiveNumber('X', 'abc', 3)).toThrow(EnvConfigError)
    expect(() => parseEnvPositiveNumber('X', 'Infinity', 3)).toThrow(
      EnvConfigError
    )
  })
})

describe('parseEnvPort', () => {
  test('defaults and valid values', () => {
    expect(parseEnvPort('X', undefined, 443)).toBe(443)
    expect(parseEnvPort('X', '6001', 443)).toBe(6001)
    expect(parseEnvPort('X', '1', 443)).toBe(1)
    expect(parseEnvPort('X', '65535', 443)).toBe(65535)
  })

  test('throws on invalid values', () => {
    expect(() => parseEnvPort('X', '0', 443)).toThrow(EnvConfigError)
    expect(() => parseEnvPort('X', '70000', 443)).toThrow(EnvConfigError)
    expect(() => parseEnvPort('X', '44.3', 443)).toThrow(EnvConfigError)
    expect(() => parseEnvPort('X', 'abc', 443)).toThrow(EnvConfigError)
  })
})

describe('parseChainIndexers', () => {
  const NAME = 'NEXT_PUBLIC_CHAIN_INDEXERS'
  const parse = (value: unknown) =>
    parseChainIndexers(
      NAME,
      typeof value === 'string' ? value : JSON.stringify(value)
    )

  test('unset or empty is no overrides', () => {
    expect(parseChainIndexers(NAME, undefined)).toEqual({})
    expect(parseChainIndexers(NAME, '')).toEqual({})
    expect(parseChainIndexers(NAME, '  ')).toEqual({})
  })

  test('parses mode and url, normalizing both', () => {
    expect(
      parse({
        'cosmoshub-4': { mode: 'tx', url: 'https://indexer.example.org' },
        'phoenix-1': {
          mode: ' ALL ',
          url: ' https://idx.example.org/terra// ',
        },
      })
    ).toEqual({
      'cosmoshub-4': { mode: 'tx', url: 'https://indexer.example.org' },
      'phoenix-1': { mode: 'all', url: 'https://idx.example.org/terra' },
    })
  })

  test.each([
    ['invalid JSON', '{bad json'],
    ['an array', '[]'],
    ['a string', '"cosmoshub-4"'],
    ['a non-object entry', { 'cosmoshub-4': 'https://indexer.example.org' }],
    [
      'an unknown key',
      {
        'cosmoshub-4': {
          mode: 'tx',
          url: 'https://indexer.example.org',
          apiKey: 'secret',
        },
      },
    ],
    [
      'a missing mode',
      { 'cosmoshub-4': { url: 'https://indexer.example.org' } },
    ],
    ['a missing url', { 'cosmoshub-4': { mode: 'tx' } }],
    [
      'a non-string mode',
      { 'cosmoshub-4': { mode: 1, url: 'https://indexer.example.org' } },
    ],
    [
      'an unknown mode',
      { 'cosmoshub-4': { mode: 'full', url: 'https://indexer.example.org' } },
    ],
    [
      'the none mode',
      { 'cosmoshub-4': { mode: 'none', url: 'https://indexer.example.org' } },
    ],
    ['a non-string url', { 'cosmoshub-4': { mode: 'tx', url: 5 } }],
    [
      'a url without a scheme',
      { 'cosmoshub-4': { mode: 'tx', url: 'indexer.example.org' } },
    ],
    [
      'a non-http url',
      { 'cosmoshub-4': { mode: 'tx', url: 'wss://indexer.example.org' } },
    ],
  ])('throws for %s', (_, value) => {
    expect(() => parse(value)).toThrow(EnvConfigError)
    expect(() => parse(value)).toThrow(`Invalid ${NAME}`)
  })

  test('the none mode points at the disabled chains setting', () => {
    expect(() =>
      parse({
        'cosmoshub-4': { mode: 'none', url: 'https://indexer.example.org' },
      })
    ).toThrow('NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS')
  })
})

describe('parseChainEndpoints rpcFallbacks', () => {
  const NAME = 'NEXT_PUBLIC_CHAIN_ENDPOINTS'
  const parse = (entry: unknown) =>
    parseChainEndpoints(NAME, JSON.stringify({ 'cosmoshub-4': entry }))

  test('keeps the order, trims, removes trailing slashes and duplicates', () => {
    expect(
      parse({
        rpc: 'https://rpc.example.org',
        rpcFallbacks: [
          ' https://rpc2.example.org/ ',
          'https://rpc3.example.org',
          'https://rpc2.example.org',
        ],
      })
    ).toEqual({
      'cosmoshub-4': {
        rpc: 'https://rpc.example.org',
        rpcFallbacks: ['https://rpc2.example.org', 'https://rpc3.example.org'],
      },
    })
  })

  test('an empty list is kept', () => {
    expect(parse({ rpcFallbacks: [] })).toEqual({
      'cosmoshub-4': { rpcFallbacks: [] },
    })
  })

  test('an entry may set only rpcFallbacks', () => {
    expect(parse({ rpcFallbacks: ['https://rpc2.example.org'] })).toEqual({
      'cosmoshub-4': { rpcFallbacks: ['https://rpc2.example.org'] },
    })
  })

  test('five fallbacks are accepted', () => {
    const five = [1, 2, 3, 4, 5].map((i) => `https://rpc${i}.example.org`)
    expect(parse({ rpcFallbacks: five })['cosmoshub-4'].rpcFallbacks).toEqual(
      five
    )
  })

  test.each([
    [
      'a string instead of an array',
      { rpcFallbacks: 'https://rpc2.example.org' },
    ],
    ['a non-string item', { rpcFallbacks: ['https://rpc2.example.org', 5] }],
    ['a non-http item', { rpcFallbacks: ['wss://rpc2.example.org'] }],
    ['an item without a scheme', { rpcFallbacks: ['rpc2.example.org'] }],
    [
      'six fallbacks',
      {
        rpcFallbacks: [1, 2, 3, 4, 5, 6].map(
          (i) => `https://rpc${i}.example.org`
        ),
      },
    ],
    ['an unknown grpc key', { grpc: ['https://grpc.example.org'] }],
    ['an entry with none of the keys', {}],
  ])('throws for %s', (_, entry) => {
    expect(() => parse(entry)).toThrow(EnvConfigError)
    expect(() => parse(entry)).toThrow(`Invalid ${NAME}`)
  })

  test('the unknown key message names the allowed keys', () => {
    expect(() => parse({ grpc: [] })).toThrow(
      'only "rpc", "rest", "rpcFallbacks", "restFallbacks" are allowed'
    )
  })
})

describe('parseEnvSwitch', () => {
  const NAME = 'NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS'

  test.each([undefined, null, '', '   '])('%j is on', (raw) => {
    expect(parseEnvSwitch(NAME, raw)).toBe(true)
  })

  test.each(['none', 'NONE', ' None '])('%j is off', (raw) => {
    expect(parseEnvSwitch(NAME, raw)).toBe(false)
  })

  test.each(['false', 'true', 'off', '0'])('%j throws', (raw) => {
    expect(() => parseEnvSwitch(NAME, raw)).toThrow(EnvConfigError)
    expect(() => parseEnvSwitch(NAME, raw)).toThrow(
      `Invalid ${NAME}: the only value is "none"`
    )
  })
})

describe('parseChainEndpoints restFallbacks', () => {
  const NAME = 'NEXT_PUBLIC_CHAIN_ENDPOINTS'
  // The parser does not check chain IDs; the Secret Network only rule is
  // checked where the chains are loaded.
  const parse = (entry: unknown) =>
    parseChainEndpoints(NAME, JSON.stringify({ 'pulsar-3': entry }))

  test('keeps the order, trims, removes trailing slashes and duplicates', () => {
    expect(
      parse({
        rest: 'https://rest.example.org',
        restFallbacks: [
          ' https://rest2.example.org/ ',
          'https://rest3.example.org',
          'https://rest2.example.org',
        ],
      })
    ).toEqual({
      'pulsar-3': {
        rest: 'https://rest.example.org',
        restFallbacks: [
          'https://rest2.example.org',
          'https://rest3.example.org',
        ],
      },
    })
  })

  test('an empty list is kept', () => {
    expect(parse({ restFallbacks: [] })).toEqual({
      'pulsar-3': { restFallbacks: [] },
    })
  })

  test('an entry may set only restFallbacks', () => {
    expect(parse({ restFallbacks: ['https://rest2.example.org'] })).toEqual({
      'pulsar-3': { restFallbacks: ['https://rest2.example.org'] },
    })
  })

  test('five fallbacks are accepted', () => {
    const five = [1, 2, 3, 4, 5].map((i) => `https://rest${i}.example.org`)
    expect(parse({ restFallbacks: five })['pulsar-3'].restFallbacks).toEqual(
      five
    )
  })

  test.each([
    [
      'a string instead of an array',
      { restFallbacks: 'https://rest2.example.org' },
      'restFallbacks for "pulsar-3" must be an array of http(s) URL strings.',
    ],
    [
      'a non-string item',
      { restFallbacks: ['https://rest2.example.org', 5] },
      'the restFallbacks endpoint for "pulsar-3" must be an http(s) URL string.',
    ],
    [
      'a non-http item',
      { restFallbacks: ['wss://rest2.example.org'] },
      'the restFallbacks endpoint for "pulsar-3" must be an http(s) URL string.',
    ],
    [
      'six fallbacks',
      {
        restFallbacks: [1, 2, 3, 4, 5, 6].map(
          (i) => `https://rest${i}.example.org`
        ),
      },
      'restFallbacks for "pulsar-3" lists 6 endpoints; at most 5 are used.',
    ],
  ])('throws for %s', (_, entry, message) => {
    expect(() => parse(entry)).toThrow(EnvConfigError)
    expect(() => parse(entry)).toThrow(`Invalid ${NAME}`)
    expect(() => parse(entry)).toThrow(message)
  })

  test('rpcFallbacks and restFallbacks are kept apart', () => {
    expect(
      parse({
        rpcFallbacks: ['https://rpc2.example.org'],
        restFallbacks: ['https://rest2.example.org'],
      })
    ).toEqual({
      'pulsar-3': {
        rpcFallbacks: ['https://rpc2.example.org'],
        restFallbacks: ['https://rest2.example.org'],
      },
    })
  })
})
