import {
  CreateClientOptions as CreateSecretNetworkClientOptions,
  SecretNetworkClient,
} from 'secretjs'

import { EndpointPool } from '../rpc/EndpointPool'

export type SecretRestFailoverOptions = {
  /**
   * Maximum number of times a query is run, across all endpoints, before it
   * rejects with the last error.
   */
  maxAttempts: number
  /**
   * How long one run of a query may take before it is abandoned and counted as
   * an endpoint failure. secretjs takes no abort signal, so the request itself
   * keeps running until the browser drops it.
   */
  requestTimeoutMs: number
}

const defaultOptions: SecretRestFailoverOptions = {
  maxAttempts: 5,
  requestTimeoutMs: 30_000,
}

/**
 * Options of the Secret Network clients: secretjs' options plus the REST
 * endpoints their read queries fail over between.
 */
export type SecretClientOptions = CreateSecretNetworkClientOptions & {
  /**
   * The chain's REST endpoints, shared by every Secret Network client of the
   * chain so they all skip an endpoint that is cooling down. If omitted, only
   * `url` is used, with the same retry limits.
   */
  restEndpoints?: EndpointPool
  restFailoverOptions?: Partial<SecretRestFailoverOptions>
}

/**
 * gRPC status codes that a gRPC gateway returns when it cannot reach or serve
 * its node: DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED and UNAVAILABLE.
 */
const TRANSIENT_GRPC_CODES = [4, 8, 14]

/**
 * Error names thrown when a request got no usable answer: `SyntaxError` for a
 * body that is not JSON (an HTML or text 429, 502, 503 or 504 page, or a
 * maintenance page), `TypeError` for a network, DNS, TLS or CORS failure in the
 * browser, `FetchError` and `AbortError` for the same on the server.
 */
const TRANSIENT_ERROR_NAMES = [
  'SyntaxError',
  'TypeError',
  'FetchError',
  'AbortError',
]

/**
 * Whether a value is an error body of a gRPC gateway (the chain's REST API),
 * meaning the node itself answered.
 */
const isGrpcGatewayError = (
  value: unknown
): value is { code: number; message: string } =>
  !!value &&
  typeof value === 'object' &&
  Number.isInteger((value as { code?: unknown }).code) &&
  (value as { code: number }).code >= 0 &&
  (value as { code: number }).code <= 16 &&
  typeof (value as { message?: unknown }).message === 'string'

class SecretRestTimeoutError extends Error {
  constructor(ms: number) {
    super(`REST request timed out after ${ms} ms`)
    this.name = 'SecretRestTimeoutError'
  }
}

/**
 * Whether a value thrown by a secretjs query means the REST endpoint did not
 * answer (rate-limited, down or unreachable), so the query can run again on
 * another endpoint.
 *
 * secretjs hides the HTTP status: it throws a JSON error body as the parsed
 * value and a body that is not JSON as a `SyntaxError`. So a 429 is recognised
 * by what is thrown:
 *
 * - A `SyntaxError`, `TypeError`, `FetchError` or `AbortError`: transient.
 * - A value that is not an `Error` and not a gRPC gateway error, such as
 *   `{"message":"API rate limit exceeded"}` from a rate limiter: transient.
 * - A gRPC gateway error (`{ code: 0-16, message }`): transient only for
 *   DEADLINE_EXCEEDED, RESOURCE_EXHAUSTED and UNAVAILABLE. Any other code means
 *   the chain answered (for example, contract not found).
 * - Any other `Error`: not transient.
 */
export const isTransientSecretRestError = (error: unknown): boolean => {
  if (error instanceof Error) {
    return (
      error instanceof SecretRestTimeoutError ||
      error instanceof SyntaxError ||
      error instanceof TypeError ||
      TRANSIENT_ERROR_NAMES.includes(error.name)
    )
  }

  if (isGrpcGatewayError(error)) {
    return TRANSIENT_GRPC_CODES.includes(error.code)
  }

  return true
}

/**
 * Runs read queries on the first REST endpoint of a pool that is not cooling
 * down, and runs a query again on the next endpoint when the current one did
 * not answer (see `isTransientSecretRestError`) or took longer than
 * `requestTimeoutMs`. Cool-downs are kept by the shared `EndpointPool`, so they
 * work exactly like the RPC transport's, except that `Retry-After` cannot be
 * read through secretjs. After `maxAttempts` runs the query rejects with the
 * last thrown value, unchanged.
 *
 * Only for queries: a transaction must never be sent again.
 */
export class SecretRestFailover<C = SecretNetworkClient> {
  private readonly options: SecretRestFailoverOptions

  constructor(
    private readonly pool: EndpointPool,
    private readonly getClient: (url: string) => C,
    options: Partial<SecretRestFailoverOptions> = {}
  ) {
    this.options = {
      ...defaultOptions,
      ...options,
    }
    if (
      !Number.isSafeInteger(this.options.maxAttempts) ||
      this.options.maxAttempts < 1
    ) {
      throw new Error('maxAttempts must be a safe integer >= 1')
    }
  }

  async query<T>(run: (client: C) => Promise<T>): Promise<T> {
    let lastError: unknown

    for (let attempt = 1; attempt <= this.options.maxAttempts; attempt++) {
      const endpoint = await this.pool.next()

      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(
          () =>
            reject(new SecretRestTimeoutError(this.options.requestTimeoutMs)),
          this.options.requestTimeoutMs
        )
      })

      try {
        const result = await Promise.race([
          // Run inside an async function so a synchronous throw is caught too.
          (async () => run(this.getClient(endpoint.url)))(),
          deadline,
        ])
        this.pool.markSuccess(endpoint)
        return result
      } catch (error) {
        if (!isTransientSecretRestError(error)) {
          // The endpoint answered; the error is the chain's or the caller's.
          this.pool.markSuccess(endpoint)
          throw error
        }

        lastError = error
        this.pool.markFailure(endpoint)
      } finally {
        clearTimeout(timer)
      }
    }

    throw lastError
  }
}

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, '')

/**
 * Create the REST failover of one Secret Network client. `primary` serves the
 * endpoint equal to `options.url`. Every other endpoint gets a read-only
 * `SecretNetworkClient`, created on first use and kept, with the same chain ID
 * and encryption settings and no wallet, so nothing can be signed or broadcast
 * through it.
 */
export const createSecretRestFailover = (
  primary: SecretNetworkClient,
  {
    restEndpoints,
    restFailoverOptions,
    url,
    chainId,
    encryptionUtils,
    encryptionSeed,
  }: SecretClientOptions
): SecretRestFailover => {
  const primaryUrl = normalizeUrl(url)
  const fallbackClients = new Map<string, SecretNetworkClient>()

  const getClient = (endpointUrl: string): SecretNetworkClient => {
    const normalized = normalizeUrl(endpointUrl)
    if (normalized === primaryUrl) {
      return primary
    }

    let client = fallbackClients.get(normalized)
    if (!client) {
      client = new SecretNetworkClient({
        url: normalized,
        chainId,
        encryptionUtils,
        encryptionSeed,
      })
      fallbackClients.set(normalized, client)
    }
    return client
  }

  return new SecretRestFailover(
    restEndpoints ?? new EndpointPool([primaryUrl]),
    getClient,
    restFailoverOptions
  )
}
