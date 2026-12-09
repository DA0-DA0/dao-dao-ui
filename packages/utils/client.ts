import {
  CosmWasmClient,
  SigningCosmWasmClient,
  SigningCosmWasmClientOptions,
} from '@cosmjs/cosmwasm-stargate'
import type { OfflineSigner } from '@cosmjs/proto-signing'
import {
  Event,
  SigningStargateClient,
  SigningStargateClientOptions,
  StargateClient,
} from '@cosmjs/stargate'
import {
  Comet1Client,
  Comet38Client,
  CometClient,
  Tendermint34Client,
  Tendermint37Client,
} from '@cosmjs/tendermint-rpc'

import {
  OmniFlix,
  bitsong,
  cosmos,
  cosmwasm,
  feemarket,
  ibc,
  interchain_security,
  kujira,
  neutron,
  noble,
  osmosis,
} from '@dao-dao/types/protobuf'

import {
  getLcdForChainId,
  getLcdsForChainId,
  getRpcsForChainId,
  isSecretNetwork,
} from './chain'
import { EndpointPool, ResilientRpcClient } from './rpc'
import {
  SecretClientOptions,
  SecretCosmWasmClient,
  SecretSigningCosmWasmClient,
} from './secret'

type HandleConnect<T, P> = (chainId: string, ...args: P[]) => Promise<T>
type ChainClientRouterOptions<T, P> = {
  /**
   * The connection handler that returns the client for a given chain ID.
   */
  handleConnect: HandleConnect<T, P>
}

/*
 * This is a client wrapper that preserves singletons of connected clients for
 * many chains.
 *
 * @example
 * ```
 * export const stargateClientRouter = new ChainClientRouter({
 *   handleConnect: (chainId: string) => StargateClient.connect(
 *     getRpcForChainId(chainId)
 *   ),
 * })
 *
 * const client = await stargateClientRouter.connect(CHAIN_ID);
 *
 * const queryResponse = await client.queryContractSmart(...);
 * ```
 */
export class ChainClientRouter<T, P> {
  private readonly handleConnect: HandleConnect<T, P>
  /**
   * Connections per chain, stored while they are still connecting so that
   * concurrent callers share one connection instead of each creating a client.
   */
  private instances: Record<string, Promise<T>> = {}

  constructor({ handleConnect }: ChainClientRouterOptions<T, P>) {
    this.handleConnect = handleConnect
  }

  /*
   * Connect to the chain and return the client or return an existing instance
   * of the client. A failed connection is not kept, so the next call tries
   * again.
   */
  connect(chainId: string, ...args: P[]): Promise<T> {
    if (!this.instances[chainId]) {
      const instance = this.handleConnect(chainId, ...args)
      this.instances[chainId] = instance
      instance.catch(() => {
        if (this.instances[chainId] === instance) {
          delete this.instances[chainId]
        }
      })
    }

    return this.instances[chainId]
  }
}

/**
 * Comet clients per chain, shared by the CosmWasm, Secret and Stargate
 * routers and by wallet signing clients, so that a chain's read queries and
 * transactions share one batching, rate-limit-aware transport.
 */
const cometClients: Record<string, Promise<CometClient>> = {}

/**
 * Get the Comet client for a chain. It uses a `ResilientRpcClient` over the
 * chain's RPC endpoints (`getRpcsForChainId`), which batches calls, caps
 * concurrent requests, and backs off and fails over when an endpoint
 * rate-limits. The client version is detected like cosmjs `connectComet`. A
 * failed connection is not kept.
 *
 * Wallet transactions use this client too (see the signing client helpers
 * below). Their lookups, gas simulation and confirmation polling fail over like
 * any query. A broadcast is sent to one endpoint and is only sent to another
 * after HTTP 429, when the first refused it before it reached the node; after
 * any other failure it is rejected without being sent again.
 */
export const getCometClientForChainId = (
  chainId: string
): Promise<CometClient> => {
  if (!cometClients[chainId]) {
    const promise = (async (): Promise<CometClient> => {
      const rpcClient = new ResilientRpcClient(getRpcsForChainId(chainId))

      // The probe client is not disconnected because the transport is shared.
      const tm37Client = Tendermint37Client.create(rpcClient)
      const version = (await tm37Client.status()).nodeInfo.version

      if (version.startsWith('0.37.')) {
        return tm37Client
      } else if (version.startsWith('0.38.')) {
        return Comet38Client.create(rpcClient)
      } else if (version.startsWith('1.')) {
        return Comet1Client.create(rpcClient)
      } else {
        return Tendermint34Client.create(rpcClient)
      }
    })()

    cometClients[chainId] = promise
    promise.catch(() => {
      if (cometClients[chainId] === promise) {
        delete cometClients[chainId]
      }
    })
  }

  return cometClients[chainId]
}

/**
 * REST endpoint pools per chain, shared by every Secret Network client of the
 * chain so that they all skip an endpoint that is cooling down.
 */
const restEndpointPools: Record<string, EndpointPool> = {}

/**
 * Get the cool-down state of a chain's REST (LCD) endpoints, built once from
 * `getLcdsForChainId`. Secret Network read queries fail over along it.
 */
export const getRestEndpointPoolForChainId = (chainId: string): EndpointPool =>
  (restEndpointPools[chainId] ??= new EndpointPool(getLcdsForChainId(chainId)))

/**
 * Options for a read-only Secret Network client of a chain: the first REST
 * endpoint, and the chain's shared REST endpoints to fail over along.
 */
const getSecretClientOptions = (chainId: string): SecretClientOptions => ({
  chainId,
  url: getLcdForChainId(chainId),
  restEndpoints: getRestEndpointPoolForChainId(chainId),
})

/**
 * Router for connecting to CosmWasmClient for the appropriate chain.
 *
 * Uses SecretCosmWasmClient for Secret Network mainnet and testnet.
 *
 * Defaults to CosmWasmClient for all other chains.
 */
export const cosmWasmClientRouter = new ChainClientRouter({
  handleConnect: async (chainId: string) => {
    const cometClient = await getCometClientForChainId(chainId)

    return isSecretNetwork(chainId)
      ? await SecretCosmWasmClient.secretCreate(
          cometClient,
          getSecretClientOptions(chainId)
        )
      : await CosmWasmClient.create(cometClient)
  },
})

/**
 * Router for connecting to SecretCosmWasmClient.
 */
export const secretCosmWasmClientRouter = new ChainClientRouter({
  handleConnect: async (chainId: string) =>
    await SecretCosmWasmClient.secretCreate(
      await getCometClientForChainId(chainId),
      getSecretClientOptions(chainId)
    ),
})

/*
 * Router for connecting to `StargateClient`.
 */
export const stargateClientRouter = new ChainClientRouter({
  handleConnect: async (chainId: string) =>
    await StargateClient.create(await getCometClientForChainId(chainId)),
})

/*
 * Factory function to make routers that connect to an RPC client with specific
 * protobufs loaded. Queries go through the chain's shared Comet client, so they
 * share its batching, rate-limit backoff and endpoint failover.
 */
const makeProtoRpcClientRouter = <T, K extends keyof T>(
  protoBundle: {
    ClientFactory: {
      createRPCQueryClient: ({
        cometClient,
      }: {
        cometClient: CometClient
      }) => Promise<T>
    }
  },
  key: K
): ChainClientRouter<T[K], never> =>
  new ChainClientRouter({
    handleConnect: async (chainId: string) =>
      (
        await protoBundle.ClientFactory.createRPCQueryClient({
          cometClient: await getCometClientForChainId(chainId),
        })
      )[key],
  })

/*
 * Router for connecting to an RPC client with Cosmos protobufs.
 */
export const cosmosProtoRpcClientRouter = makeProtoRpcClientRouter(
  cosmos,
  'cosmos'
)

/*
 * Router for connecting to an RPC client with IBC protobufs.
 */
export const ibcProtoRpcClientRouter = makeProtoRpcClientRouter(ibc, 'ibc')

/*
 * Router for connecting to an RPC client with interchain security protobufs.
 */
export const interchainSecurityProtoRpcClientRouter = makeProtoRpcClientRouter(
  interchain_security,
  'interchain_security'
)

/*
 * Router for connecting to an RPC client with CosmWasm protobufs.
 */
export const cosmwasmProtoRpcClientRouter = makeProtoRpcClientRouter(
  cosmwasm,
  'cosmwasm'
)

/*
 * Router for connecting to an RPC client with Osmosis protobufs.
 */
export const osmosisProtoRpcClientRouter = makeProtoRpcClientRouter(
  osmosis,
  'osmosis'
)

/*
 * Router for connecting to an RPC client with Noble protobufs.
 */
export const nobleProtoRpcClientRouter = makeProtoRpcClientRouter(
  noble,
  'noble'
)

/*
 * Router for connecting to an RPC client with Neutron protobufs.
 */
export const neutronProtoRpcClientRouter = makeProtoRpcClientRouter(
  neutron,
  'neutron'
)

/*
 * Router for connecting to an RPC client with Kujira protobufs.
 */
export const kujiraProtoRpcClientRouter = makeProtoRpcClientRouter(
  kujira,
  'kujira'
)

/*
 * Router for connecting to an RPC client with OmniFlix protobufs.
 */
export const omniflixProtoRpcClientRouter = makeProtoRpcClientRouter(
  OmniFlix,
  'OmniFlix'
)

/*
 * Router for connecting to an RPC client with feemarket protobufs.
 */
export const feemarketProtoRpcClientRouter = makeProtoRpcClientRouter(
  feemarket,
  'feemarket'
)

/*
 * Router for connecting to an RPC client with BitSong protobufs.
 */
export const bitsongProtoRpcClientRouter = makeProtoRpcClientRouter(
  bitsong,
  'bitsong'
)

/**
 * Get CosmWasmClient for the appropriate chain.
 *
 * Uses SecretCosmWasmClient for Secret Network mainnet and testnet.
 *
 * Defaults to CosmWasmClient for all other chains.
 */
export const getCosmWasmClientForChainId = async (
  chainId: string
): Promise<CosmWasmClient> =>
  isSecretNetwork(chainId)
    ? await secretCosmWasmClientRouter.connect(chainId)
    : await cosmWasmClientRouter.connect(chainId)

/**
 * Get a `SigningCosmWasmClient` for a wallet over the chain's shared Comet
 * client (see `getCometClientForChainId`), so its queries and broadcasts use
 * the same ordered endpoint list as read queries.
 */
export const getSigningCosmWasmClientForChainId = async (
  chainId: string,
  signer: OfflineSigner,
  options?: SigningCosmWasmClientOptions
): Promise<SigningCosmWasmClient> =>
  SigningCosmWasmClient.createWithSigner(
    await getCometClientForChainId(chainId),
    signer,
    options
  )

/**
 * Get a `SigningStargateClient` for a wallet over the chain's shared Comet
 * client (see `getCometClientForChainId`).
 */
export const getSigningStargateClientForChainId = async (
  chainId: string,
  signer: OfflineSigner,
  options?: SigningStargateClientOptions
): Promise<SigningStargateClient> =>
  SigningStargateClient.createWithSigner(
    await getCometClientForChainId(chainId),
    signer,
    options
  )

/**
 * Get a `SecretSigningCosmWasmClient` for a wallet over the chain's shared
 * Comet client (see `getCometClientForChainId`). Secret contract executions
 * are sent through the REST endpoint in `secretOptions.url` only. Its read
 * queries fail over along the chain's shared REST endpoints (see
 * `getRestEndpointPoolForChainId`) unless `secretOptions` sets its own.
 */
export const getSecretSigningCosmWasmClientForChainId = async (
  chainId: string,
  signer: OfflineSigner,
  options: SigningCosmWasmClientOptions,
  secretOptions: SecretClientOptions
): Promise<SecretSigningCosmWasmClient> =>
  SecretSigningCosmWasmClient.secretCreateWithSigner(
    await getCometClientForChainId(chainId),
    signer,
    options,
    {
      restEndpoints: getRestEndpointPoolForChainId(chainId),
      ...secretOptions,
    }
  )

/**
 * In response events from a transaction with a wasm event, gets the attribute
 * key for a given contract address.
 */
export const findWasmAttributeValue = (
  chainId: string,
  events: readonly Event[],
  contractAddress: string,
  attributeKey: string
): string | undefined => {
  const wasmEvent = events.find(
    ({ type, attributes }) =>
      type === 'wasm' &&
      attributes.some(
        ({ key, value }) =>
          key ===
            (isSecretNetwork(chainId)
              ? 'contract_address'
              : '_contract_address') && value === contractAddress
      ) &&
      attributes.some(({ key }) => key === attributeKey)
  )
  return wasmEvent?.attributes.find(({ key }) => key === attributeKey)!.value
}

/**
 * In response events from a transaction, gets the first attribute value for an
 * attribute key in the first event of a given type.
 */
export const findEventsAttributeValue = (
  events: readonly Event[],
  eventType: string,
  attributeKey: string
): string | undefined =>
  events.flatMap(
    ({ type, attributes }) =>
      (type === eventType &&
        attributes.find(({ key }) => key === attributeKey)) ||
      []
  )[0]?.value
