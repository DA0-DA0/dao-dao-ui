import { CometClient, Tendermint34Client, HttpEndpoint } from "@cosmjs/tendermint-rpc";
import { QueryClient } from "@cosmjs/stargate";
export const createRPCQueryClient = async ({
  rpcEndpoint,
  cometClient
}: {
  rpcEndpoint: string | HttpEndpoint;
  cometClient?: never;
} | {
  rpcEndpoint?: never;
  /**
   * An already connected client to query through, such as one that shares a
   * resilient transport, used instead of connecting to an endpoint.
   */
  cometClient: CometClient;
}) => {
  const tmClient = cometClient ?? await Tendermint34Client.connect(rpcEndpoint!);
  const client = new QueryClient(tmClient);
  return {
    cosmos: {
      auth: {
        v1beta1: (await import("../cosmos/auth/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      authz: {
        v1beta1: (await import("../cosmos/authz/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      bank: {
        v1beta1: (await import("../cosmos/bank/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      base: {
        tendermint: {
          v1beta1: (await import("../cosmos/base/tendermint/v1beta1/query.rpc.Service")).createRpcQueryExtension(client)
        }
      },
      distribution: {
        v1beta1: (await import("../cosmos/distribution/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      feegrant: {
        v1beta1: (await import("../cosmos/feegrant/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      gov: {
        v1: (await import("../cosmos/gov/v1/query.rpc.Query")).createRpcQueryExtension(client),
        v1beta1: (await import("../cosmos/gov/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      mint: {
        v1beta1: (await import("../cosmos/mint/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      params: {
        v1beta1: (await import("../cosmos/params/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      slashing: {
        v1beta1: (await import("../cosmos/slashing/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      staking: {
        v1beta1: (await import("../cosmos/staking/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      tx: {
        v1beta1: (await import("../cosmos/tx/v1beta1/service.rpc.Service")).createRpcQueryExtension(client)
      },
      upgrade: {
        v1beta1: (await import("../cosmos/upgrade/v1beta1/query.rpc.Query")).createRpcQueryExtension(client)
      }
    },
    neutron: {
      cron: (await import("./cron/query.rpc.Query")).createRpcQueryExtension(client),
      dex: (await import("./dex/query.rpc.Query")).createRpcQueryExtension(client),
      feeburner: (await import("./feeburner/query.rpc.Query")).createRpcQueryExtension(client),
      feerefunder: (await import("./feerefunder/query.rpc.Query")).createRpcQueryExtension(client),
      interchainqueries: (await import("./interchainqueries/query.rpc.Query")).createRpcQueryExtension(client),
      interchaintxs: {
        v1: (await import("./interchaintxs/v1/query.rpc.Query")).createRpcQueryExtension(client)
      },
      revenue: (await import("./revenue/query.rpc.Query")).createRpcQueryExtension(client)
    }
  };
};