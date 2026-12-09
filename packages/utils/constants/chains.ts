import { Chain } from '@chain-registry/types'

import {
  AnyChain,
  BaseChainConfig,
  ChainId,
  CodeHashConfig,
  CodeIdConfig,
  ContractVersion,
  PolytoneConfig,
  SupportedChainConfig,
  SupportedChainIndexerMode,
  TokenType,
} from '@dao-dao/types'

import { NftBasedCreatorId } from './adapters'
import _ALL_CODE_HASHES from './codeHashes.json'
import _ALL_CODE_IDS from './codeIds.json'
import {
  CHAIN_ENDPOINT_OVERRIDES,
  CHAIN_INDEXER_OVERRIDES,
  CHAIN_REGISTRY_ENDPOINTS_ENABLED,
  INDEXER_DISABLED_CHAIN_IDS,
  INDEXER_URL,
  MAINNET,
  SUPPORTED_CHAIN_ID_ALLOWLIST,
} from './env'
import { EnvConfigError } from './envParsers'
import { TEST_ENV } from './other'
import _ALL_POLYTONE from './polytone.json'
import { chains, convertChainRegistryChainToAnyChain } from './registry'
import { RPC_FALLBACK_ENDPOINTS } from './rpc'

const ALL_CODE_HASHES = _ALL_CODE_HASHES as unknown as Partial<
  Record<ChainId, Partial<Record<ContractVersion, CodeHashConfig>>>
>
const ALL_CODE_IDS = TEST_ENV
  ? // Fetched later in convertConfiguredChainToSupportedChain.
    {}
  : (_ALL_CODE_IDS as unknown as Partial<
      Record<ChainId, Partial<Record<ContractVersion, CodeIdConfig>>>
    >)
const ALL_POLYTONE = _ALL_POLYTONE as unknown as Partial<
  Record<ChainId, PolytoneConfig>
>

/**
 * Chains where DAO DAO is deployed.
 */
const BASE_SUPPORTED_CHAINS: Omit<
  SupportedChainConfig,
  'codeIds' | 'allCodeIds' | 'codeHashes' | 'allCodeHashes' | 'polytone'
>[] = TEST_ENV
  ? []
  : [
      {
        chainId: ChainId.CosmosHubMainnet,
        name: 'cosmos',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#5064fb',
        factoryContractAddress:
          'cosmos19jjaejvhfyqzjlgc6l2xa7w3gwwtvx4qvgad2gkw5dynxx2lmpxq9s5g3y',
        explorerUrlTemplates: {
          tx: 'https://mintscan.io/cosmos/tx/REPLACE',
          gov: 'https://mintscan.io/cosmos/proposals',
          govProp: 'https://mintscan.io/cosmos/proposals/REPLACE',
          wallet: 'https://mintscan.io/cosmos/account/REPLACE',
        },
        latestVersion: ContractVersion.V271,
      },
      {
        chainId: ChainId.JunoMainnet,
        name: 'juno',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#f74a49',
        factoryContractAddress:
          'juno1f3xxy7cw5lvljf38ehhcxavxlawpmkezq7qtrhesvympfudjvlaqzz6exr',
        kado: {
          network: 'JUNO',
        },
        subDaos: [
          'juno1nmezpepv3lx45mndyctz2lzqxa6d9xzd2xumkxf7a6r4nxt0y95qypm6c0',
          'juno1gyjl26rnqqyk6cuh6nqtvx8t885jgqagusvpqpvtgaygcjg2wjdqz0rzle',
          'juno1n34v729jqgysm5w0unukpt4kvqu4wqyacsv4krmd40f7pz5ruzwqau7e6m',
          'juno1mjsgk02jyn72jm2x7fgw72uu9wj7xy0v6pnuj2jd3aq7rgeqg5qq4dnhes',
        ],
        explorerUrlTemplates: {
          tx: 'https://ping.pub/juno/tx/REPLACE',
          gov: 'https://ping.pub/juno/gov',
          govProp: 'https://ping.pub/juno/gov/REPLACE',
          wallet: 'https://ping.pub/juno/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      {
        chainId: ChainId.OsmosisMainnet,
        name: 'osmosis',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#5604e8',
        factoryContractAddress:
          'osmo1qpszqk458arkkdff5z4vrqlqv4k2n9a0tjme23vn00uyt30nrr7sfe87cv',
        kado: {
          network: 'OSMOSIS',
        },
        explorerUrlTemplates: {
          tx: 'https://mintscan.io/osmosis/txs/REPLACE',
          gov: 'https://mintscan.io/osmosis/proposals',
          govProp: 'https://mintscan.io/osmosis/proposals/REPLACE',
          wallet: 'https://mintscan.io/osmosis/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      {
        chainId: ChainId.NeutronMainnet,
        name: 'neutron',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#000000',
        factoryContractAddress:
          'neutron1asszs9mjglv2rzpeu8fzlsa0cy55th0jkv27hsw3ulddt7f74gpsrqhatg',
        explorerUrlTemplates: {
          tx: 'https://neutron.celat.one/neutron-1/txs/REPLACE',
          wallet: 'https://neutron.celat.one/neutron-1/accounts/REPLACE',
        },
        latestVersion: ContractVersion.V270,
        valence: {
          servicesManager:
            'neutron1gantvpnat0la8kkkzrnj48d5d8wxdjllh5r2w4r2hcrpwy00s69quypupa',
          rebalancer:
            'neutron1qs6mzpmcw3dvg5l8nyywetcj326scszdj7v4pfk55xwshd4prqnqfwc0z2',
        },
        other: {
          govSpamDb:
            'neutron1zgqhpaynwlfsgvlugjhv2wahdkfpfsvfl7x0n70syl680vx8ca0qzq6u9w',
        },
      },
      // {
      //   chainId: ChainId.StargazeMainnet,
      //   name: 'stargaze',
      //   mainnet: true,
      //   indexer: SupportedChainIndexerMode.Tx,
      //   accentColor: '#8ac3cc',
      //   factoryContractAddress:
      //     'stars1rncaxmp9n0cw6l5uw9qjwzptqjckdrk99hewh857j72pr3gv7tzqv5s88r',
      //   explorerUrlTemplates: {
      //     tx: 'https://mintscan.io/stargaze/txs/REPLACE',
      //     gov: 'https://mintscan.io/stargaze/proposals',
      //     govProp: 'https://mintscan.io/stargaze/proposals/REPLACE',
      //     wallet: 'https://mintscan.io/stargaze/account/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V270,
      // },
      {
        chainId: ChainId.MigalooMainnet,
        name: 'migaloo',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#3ccd64',
        factoryContractAddress:
          'migaloo1d08e0gph0awec2ut76tzh92c6ftl6n85wpm0gq8xxe0eu8j97kzqpys8nw',
        explorerUrlTemplates: {
          tx: 'https://inbloc.org/migaloo/transactions/REPLACE',
          gov: 'https://inbloc.org/migaloo/governance',
          govProp: 'https://inbloc.org/migaloo/proposal/REPLACE',
          wallet: 'https://inbloc.org/migaloo/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      {
        chainId: ChainId.TerraMainnet,
        name: 'terra',
        mainnet: true,
        indexer: SupportedChainIndexerMode.Tx,
        overrideChainImageUrl: '/chains/terra.png',
        accentColor: '#113da5',
        factoryContractAddress:
          'terra1hm8w8474vq46fj4na9cjaud2ruzddhc0xttu87tg8s667ncsnhtq3l04mj',
        explorerUrlTemplates: {
          tx: 'https://chainsco.pe/terra2/tx/REPLACE',
          gov: 'https://chainsco.pe/terra2/governance',
          govProp: 'https://chainsco.pe/terra2/governance/proposal/REPLACE',
          wallet: 'https://chainsco.pe/terra2/address/REPLACE',
        },
        tokenDaoType: 'both',
        latestVersion: ContractVersion.V270,
      },
      {
        // Ensure this chain stays below Terra so that the logic in
        // makeGetDaoStaticProps works with Terra Classic fallback.
        chainId: ChainId.TerraClassicMainnet,
        name: 'terraclassic',
        mainnet: true,
        indexer: SupportedChainIndexerMode.Tx,
        accentColor: '#ffd842',
        noInstantiate2Create: true,
        factoryContractAddress:
          'terra1utde3xa30zf6ntf0vz8wqd4ljplgpaztrkmp4x2vayaqq2kkyf6qmsz68l',
        explorerUrlTemplates: {
          tx: 'https://finder.terra-classic.hexxagon.io/mainnet/tx/REPLACE',
          gov: 'https://ping.pub/terra-luna/gov',
          govProp: 'https://ping.pub/terra-luna/gov/REPLACE',
          wallet:
            'https://finder.terra-classic.hexxagon.io/mainnet/address/REPLACE',
        },
        tokenDaoType: TokenType.Cw20,
        latestVersion: ContractVersion.V270,
      },
      {
        chainId: ChainId.OraichainMainnet,
        name: 'oraichain',
        mainnet: true,
        indexer: SupportedChainIndexerMode.None,
        overrideChainImageUrl: '/chains/oraichain.svg',
        accentColor: '#ffffff',
        factoryContractAddress:
          'orai1wkmqccusdlnxpvwejpm73nlt3dqjrg5evyzld2kxgty3w4zfc4vsjrlrav',
        explorerUrlTemplates: {
          tx: 'https://scan.orai.io/txs/REPLACE',
          gov: 'https://scan.orai.io/proposals',
          govProp: 'https://scan.orai.io/proposals/REPLACE',
          wallet: 'https://scan.orai.io/account/REPLACE',
        },
        tokenDaoType: TokenType.Cw20,
        latestVersion: ContractVersion.V270,
      },
      // Kujira is no longer supported
      // {
      //   chainId: ChainId.KujiraMainnet,
      //   name: 'kujira',
      //   mainnet: true,
      //   indexer: SupportedChainIndexerMode.Tx,
      //   accentColor: '#e53935',
      //   // Permissioned, only Kujira governance can create DAOs.
      //   factoryContractAddress:
      //     'kujira1d4zzt4y0meqr9m3k55w0k0zztpfwm8dulvv4zsnap8cd2na9uhdqemhppe',
      //   createViaGovernance: true,
      //   explorerUrlTemplates: {
      //     tx: 'https://finder.kujira.network/kaiyo-1/tx/REPLACE',
      //     gov: 'https://kujira.network/govern',
      //     govProp: 'https://kujira.network/govern/REPLACE',
      //     wallet: 'https://finder.kujira.network/kaiyo-1/address/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V250,
      // },
      {
        chainId: ChainId.ThorchainMainnet,
        name: 'thorchain',
        mainnet: true,
        noGov: true,
        indexer: SupportedChainIndexerMode.None,
        createSubDaoViaDao: true,
        accentColor: '#00eed1',
        factoryContractAddress:
          'thor1d8thneasuuhrflhel59hcvj77rj5vf6vjmz3njsu5n3ss94jjh5s73xqh5',
        explorerUrlTemplates: {
          tx: 'https://thorchain.net/tx/REPLACE',
          wallet: 'https://thorchain.net/address/REPLACE',
        },
        latestVersion: ContractVersion.V271,
      },
      // BitSong is no longer supported
      // {
      //   chainId: ChainId.BitsongMainnet,
      //   name: 'bitsong',
      //   mainnet: true,
      //   indexer: SupportedChainIndexerMode.Tx,
      //   accentColor: '#c53381',
      //   factoryContractAddress:
      //     'bitsong1glrutywr7268g9ew0uwj6xq5z5hv7rv0t7pum9gyvpkj7egty5cqzf7rdt',
      //   tokenCreationFactoryAddress:
      //     'bitsong16jp4jd68hzpc9a88mqcg3mnktjhgrlyv96shx4zvt522zzq99afsdldd04',
      //   subDaos: [
      //     'bitsong1qfwdjcmxgjr9jwa2grhf7pce87afx57j2664tvhh29j7r68a9tgqj9kuf3',
      //   ],
      //   explorerUrlTemplates: {
      //     tx: 'https://explorer.chainroot.io/bitsong/transactions/REPLACE',
      //     gov: 'https://explorer.chainroot.io/bitsong/proposals',
      //     govProp: 'https://explorer.chainroot.io/bitsong/proposals/REPLACE',
      //     wallet: 'https://explorer.chainroot.io/bitsong/accounts/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V270,
      // },
      // OmniFlix Hub is no longer supported
      // {
      //   chainId: ChainId.OmniflixHubMainnet,
      //   name: 'omniflixhub',
      //   mainnet: true,
      //   indexer: SupportedChainIndexerMode.Tx,
      //   accentColor: '#d71d6a',
      //   factoryContractAddress:
      //     'omniflix1rg5jtk5984e3um65l92pagexxj9z6xrkkaw2lrrkhfeyq4376rlsf6j04f',
      //   explorerUrlTemplates: {
      //     tx: 'https://mintscan.io/omniflix/txs/REPLACE',
      //     gov: 'https://mintscan.io/omniflix/proposals',
      //     govProp: 'https://mintscan.io/omniflix/proposals/REPLACE',
      //     wallet: 'https://mintscan.io/omniflix/account/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V270,
      // },
      {
        chainId: ChainId.CosmosHubProviderTestnet,
        name: 'cosmosprovider',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#5064fb',
        factoryContractAddress:
          'cosmos1re4sge3zf9fr8g0j0q4lf6ks2gedq50qgp8jvhac7agavjvlhrdqqp5wqr',
        explorerUrlTemplates: {
          tx: 'https://explorer.polypore.xyz/provider/tx/REPLACE',
          gov: 'https://explorer.polypore.xyz/provider/gov',
          govProp: 'https://explorer.polypore.xyz/provider/gov/REPLACE',
          wallet: 'https://explorer.polypore.xyz/provider/account/REPLACE',
        },
        latestVersion: ContractVersion.V271,
      },
      {
        chainId: ChainId.JunoTestnet,
        name: 'juno',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#f74a49',
        factoryContractAddress:
          'juno10kkn698hpzm07kj0klhj3hrkxjsmngj9598esypm5kh9hfpealpq9vjvcw',
        explorerUrlTemplates: {
          tx: 'https://testnet.ping.pub/juno/tx/REPLACE',
          gov: 'https://testnet.ping.pub/juno/gov',
          govProp: 'https://testnet.ping.pub/juno/gov/REPLACE',
          wallet: 'https://testnet.ping.pub/juno/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      {
        chainId: ChainId.OsmosisTestnet,
        name: 'osmosis',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#5604e8',
        factoryContractAddress:
          'osmo1em9rp0zucf9dm7luqf06n20ke9dj9q0yyyd26k5w348sm8rq7h4qwrx8uw',
        explorerUrlTemplates: {
          tx: 'https://testnet.ping.pub/osmosis/tx/REPLACE',
          gov: 'https://testnet.ping.pub/osmosis/gov',
          govProp: 'https://testnet.ping.pub/osmosis/gov/REPLACE',
          wallet: 'https://testnet.ping.pub/osmosis/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      // {
      //   chainId: ChainId.StargazeTestnet,
      //   name: 'stargaze',
      //   mainnet: false,
      //   indexer: SupportedChainIndexerMode.None,
      //   accentColor: '#8ac3cc',
      //   factoryContractAddress:
      //     'stars1ezkctzcnrvnwy94d6vjp2zkg68z272qndw688crzhh9nn4ud0q6sw8z03f',
      //   explorerUrlTemplates: {
      //     tx: 'https://testnet.ping.pub/stargaze/tx/REPLACE',
      //     gov: 'https://testnet.ping.pub/stargaze/gov',
      //     govProp: 'https://testnet.ping.pub/stargaze/gov/REPLACE',
      //     wallet: 'https://testnet.ping.pub/stargaze/account/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V270,
      // },
      {
        chainId: ChainId.MigalooTestnet,
        name: 'migaloo',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#3ccd64',
        factoryContractAddress:
          'migaloo1x393zjpv0ve7wk2w3d40gwjxeww7n8c0unxtdf87u366dlvazryq239pxu',
        explorerUrlTemplates: {
          tx: 'https://testnet.ping.pub/migaloo/tx/REPLACE',
          gov: 'https://testnet.ping.pub/migaloo/gov',
          govProp: 'https://testnet.ping.pub/migaloo/gov/REPLACE',
          wallet: 'https://testnet.ping.pub/migaloo/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      // Kujira Testnet is halted indefinitely
      // {
      //   chainId: ChainId.KujiraTestnet,
      //   name: 'kujira',
      //   mainnet: false,
      //   indexer: SupportedChainIndexerMode.None,
      //   accentColor: '#e53935',
      //   factoryContractAddress:
      //     'kujira13aa6np9kh2ejue5mgqd88ktmkmswcs4vyn6djtf3d0h8n0dt2uysfxx9a7',
      //   explorerUrlTemplates: {
      //     tx: 'https://finder.kujira.network/harpoon-4/tx/REPLACE',
      //     // cannot link directly to testnet
      //     // gov: 'https://kujira.network/govern',
      //     // cannot link directly to testnet
      //     // govProp: 'https://kujira.network/govern/REPLACE',
      //     wallet: 'https://finder.kujira.network/harpoon-4/address/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V260,
      // },
      {
        chainId: ChainId.NeutronTestnet,
        name: 'neutron',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#000000',
        factoryContractAddress:
          'neutron1caflev8smuslum9uque5z2qhma8xxxmap5dafeynekl37s966k8sq034r4',
        explorerUrlTemplates: {
          tx: 'https://neutron.celat.one/pion-1/txs/REPLACE',
          wallet: 'https://neutron.celat.one/pion-1/accounts/REPLACE',
        },
        latestVersion: ContractVersion.V270,
      },
      // BitSong Testnet is halted indefinitely
      // {
      //   chainId: ChainId.BitsongTestnet,
      //   name: 'bitsong',
      //   mainnet: false,
      //   indexer: SupportedChainIndexerMode.None,
      //   accentColor: '#c53381',
      //   factoryContractAddress:
      //     'bitsong1zftu69lqmhgwyuqlyawssrm62h58hqyl0gvv4n9aj8pvkr6qqd8s2wl5ve',
      //   tokenCreationFactoryAddress:
      //     'bitsong13ackt4dv4ngt4jpngnvyyecjhu33w6gge3mad3n9vc0qkqcrk6cqzfm9vx',
      //   latestVersion: ContractVersion.V260,
      // },
      // OmniFlix Hub Testnet is no longer supported
      // {
      //   chainId: ChainId.OmniflixHubTestnet,
      //   name: 'omniflixhub',
      //   mainnet: false,
      //   indexer: SupportedChainIndexerMode.None,
      //   accentColor: '#d71d6a',
      //   factoryContractAddress:
      //     'omniflix1dlz906ww79sq49yykjvvlkf9fu0tv4u94gywfd7ldrtyjd8873hqufdvuc',
      //   explorerUrlTemplates: {
      //     tx: 'https://testnet.ping.pub/omniflix/tx/REPLACE',
      //     gov: 'https://testnet.ping.pub/omniflix/gov',
      //     govProp: 'https://testnet.ping.pub/omniflix/gov/REPLACE',
      //     wallet: 'https://testnet.ping.pub/omniflix/account/REPLACE',
      //   },
      //   latestVersion: ContractVersion.V270,
      // },
      {
        chainId: ChainId.SecretTestnet,
        name: 'secret',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#000000',
        factoryContractAddress: 'secret1us532v7wpky7af5vhk68nj7th976d6lygpalaf',
        noInstantiate2Create: true,
        explorerUrlTemplates: {
          tx: 'https://secretnodes.com/pulsar/transactions/REPLACE',
          gov: 'https://secretnodes.com/pulsar/governance',
          govProp: 'https://secretnodes.com/pulsar/proposals/REPLACE',
          wallet: 'https://secretnodes.com/pulsar/accounts/REPLACE',
        },
        tokenDaoType: TokenType.Cw20,
        latestVersion: ContractVersion.V242,
      },
      {
        chainId: ChainId.BabylonTestnet,
        name: 'babylon',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#ce6533',
        factoryContractAddress:
          'bbn1jwx9r9hcdmcag2zka3dwsg4ekx965ega3wd9gl90pd46gcp7ecnqh3se4m',
        explorerUrlTemplates: {
          tx: 'https://babylon-testnet.l2scan.co/tx/REPLACE',
          gov: 'https://babylon-testnet.l2scan.co/proposals',
          wallet: 'https://babylon-testnet.l2scan.co/address/REPLACE',
        },
        tokenDaoType: TokenType.Cw20,
        noTokenCreation: true,
        latestVersion: ContractVersion.V260,
        daoCreatorDisabled: {
          // No NFTs on Babylon.
          [NftBasedCreatorId]: 'unsupported',
        },
      },
      {
        chainId: ChainId.ThorchainStagenet,
        name: 'thorchain',
        mainnet: false,
        noGov: true,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#00eed1',
        factoryContractAddress:
          'sthor122ht2h5ca482vlyqt22ecs6yw5n8f3rx6mwj9wu3jym99ct9xl2qj4cgrz',
        explorerUrlTemplates: {
          tx: 'https://runescan.io/tx/REPLACE?network=stagenet',
          wallet: 'https://runescan.io/address/REPLACE?network=stagenet',
        },
        latestVersion: ContractVersion.V271,
      },
      {
        chainId: ChainId.DaodiseoTestnet,
        name: 'daodiseo',
        mainnet: false,
        indexer: SupportedChainIndexerMode.None,
        accentColor: '#a454ac',
        factoryContractAddress:
          'odiseo124x902fdvdcaawkr7njtjtccx94jq5vq4vtw6mhshxlrjqqxezqqgzgzrq',
        explorerUrlTemplates: {
          tx: 'https://testnet.explorer.chaintools.tech/odiseo/tx/REPLACE',
          gov: 'https://testnet.explorer.chaintools.tech/odiseo/gov',
          govProp:
            'https://testnet.explorer.chaintools.tech/odiseo/gov/REPLACE',
          wallet:
            'https://testnet.explorer.chaintools.tech/odiseo/account/REPLACE',
        },
        latestVersion: ContractVersion.V271,
      },
      {
        chainId: ChainId.KopiMainnet,
        name: 'kopi',
        mainnet: true,
        accentColor: '#b4e07c',
        factoryContractAddress:
          'kopi1gyh4td7v96mucr4eaksd2msg0jv0mcn9a5yj85vx5l7hty3tu9psxraxed',
        explorerUrlTemplates: {
          tx: 'https://explorer.kopi.money/luwak-1/tx/REPLACE',
          gov: 'https://explorer.kopi.money/luwak-1/gov',
          govProp: 'https://explorer.kopi.money/luwak-1/gov/REPLACE',
          wallet: 'https://explorer.kopi.money/luwak-1/account/REPLACE',
        },
        latestVersion: ContractVersion.V270,
        indexer: SupportedChainIndexerMode.None,
      },
      {
        chainId: ChainId.RegenMainnet,
        name: 'regen',
        mainnet: true,
        indexer: SupportedChainIndexerMode.Tx,
        noTokenCreation: true,
        accentColor: '#53b878',
        factoryContractAddress:
          'regen1gg4etmpcvnk49fwxn0tuvn2cw7txvhcrkmgltnxur7r6gc2xl5fsdz2kut',
        explorerUrlTemplates: {
          tx: 'https://explorer.chainroot.io/regen/transactions/REPLACE',
          gov: 'https://explorer.chainroot.io/regen/proposals',
          govProp: 'https://explorer.chainroot.io/regen/proposals/REPLACE',
          wallet: 'https://explorer.chainroot.io/regen/accounts/REPLACE',
        },
        latestVersion: ContractVersion.V280Alpha2,
      },
      {
        chainId: ChainId.RegenTestnet,
        name: 'regen',
        mainnet: false,
        indexer: SupportedChainIndexerMode.Tx,
        accentColor: '#53b878',
        factoryContractAddress:
          'regen1cpewugrc7gx9lx9qf63ahxsslhs004zvdfuagdunfpfqzxn3fnyq5drgqn',
        explorerUrlTemplates: {
          tx: 'https://explorer-regen-upgrade.vitwit.com/regen-upgrade/tx/REPLACE',
          gov: 'https://explorer-regen-upgrade.vitwit.com/regen-upgrade/gov',
          govProp:
            'https://explorer-regen-upgrade.vitwit.com/regen-upgrade/gov/REPLACE',
          wallet:
            'https://explorer-regen-upgrade.vitwit.com/regen-upgrade/account/REPLACE',
        },
        latestVersion: ContractVersion.V280Alpha2,
      },
    ]

const convertConfiguredChainToSupportedChain = (
  chain: (typeof BASE_SUPPORTED_CHAINS)[number]
): SupportedChainConfig => {
  // If testing, use the test codeIds. It's safe to require fs and path here
  // since this will only run in a node environment.
  const allCodeIdsToUse = TEST_ENV
    ? JSON.parse(
        // eslint-disable-next-line regex/invalid
        // Use `eval('require')` instead of `require` so webpack doesn't attempt
        // to bundle these node packages in the browser. The test environment is
        // only used in tests run by node, so these will never be used in the
        // browser.
        //
        // eslint-disable-next-line regex/invalid
        eval('require')('fs').readFileSync(
          // eslint-disable-next-line regex/invalid
          eval('require')('path').join(__dirname, './codeIds.test.json'),
          'utf8'
        )
      )
    : ALL_CODE_IDS

  const allCodeIds = allCodeIdsToUse[chain.chainId as ChainId] || {}
  const codeIds = allCodeIds[chain.latestVersion] || {}

  return {
    ...chain,
    codeIds,
    allCodeIds,
    codeHashes:
      ALL_CODE_HASHES[chain.chainId as ChainId]?.[chain.latestVersion],
    allCodeHashes: ALL_CODE_HASHES[chain.chainId as ChainId],
    polytone: ALL_POLYTONE[chain.chainId as ChainId],
  }
}

// Fail the build when the indexer is turned off for a chain that is not
// supported, since it would silently have no effect.
const unknownIndexerDisabledChainIds = TEST_ENV
  ? []
  : INDEXER_DISABLED_CHAIN_IDS.filter(
      (chainId) => !BASE_SUPPORTED_CHAINS.some((c) => c.chainId === chainId)
    )
if (unknownIndexerDisabledChainIds.length) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS',
    `not supported chain IDs: ${unknownIndexerDisabledChainIds.join(', ')}.`
  )
}

// Fail the build when an operator's indexer names a chain that is not
// supported, or a chain whose indexer is also turned off.
const unknownIndexerOverrideChainIds = TEST_ENV
  ? []
  : Object.keys(CHAIN_INDEXER_OVERRIDES).filter(
      (chainId) => !BASE_SUPPORTED_CHAINS.some((c) => c.chainId === chainId)
    )
if (unknownIndexerOverrideChainIds.length) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_CHAIN_INDEXERS',
    `not supported chain IDs: ${unknownIndexerOverrideChainIds.join(', ')}.`
  )
}
const contradictoryIndexerChainIds = Object.keys(
  CHAIN_INDEXER_OVERRIDES
).filter((chainId) => INDEXER_DISABLED_CHAIN_IDS.includes(chainId))
if (contradictoryIndexerChainIds.length) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_CHAIN_INDEXERS',
    `${contradictoryIndexerChainIds.join(', ')} also listed in NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS; remove each chain from one of the two variables.`
  )
}

/**
 * Apply the deployment's indexer settings to a chain's indexer mode:
 * 1. a chain with its own indexer in `NEXT_PUBLIC_CHAIN_INDEXERS` gets that
 *    entry's mode;
 * 2. otherwise the indexer is turned off when DAO DAO's indexer is turned off
 *    (`NEXT_PUBLIC_INDEXER_URL=none`) or the chain is listed in
 *    `NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS`;
 * 3. otherwise the built-in mode is kept.
 * Every `chainIsIndexed` gate and the indexer up status check follow the
 * result, and `getIndexerUrlForChainId` returns the matching URL.
 */
const applyIndexerSettings = <
  T extends { chainId: string; indexer: SupportedChainIndexerMode },
>(
  chain: T
): T => {
  const override = CHAIN_INDEXER_OVERRIDES[chain.chainId]
  if (override) {
    return { ...chain, indexer: override.mode as SupportedChainIndexerMode }
  }
  return !INDEXER_URL || INDEXER_DISABLED_CHAIN_IDS.includes(chain.chainId)
    ? { ...chain, indexer: SupportedChainIndexerMode.None }
    : chain
}

// Extract info from JSON config.
export let SUPPORTED_CHAINS: SupportedChainConfig[] = BASE_SUPPORTED_CHAINS.map(
  (chain) => convertConfiguredChainToSupportedChain(applyIndexerSettings(chain))
)

export const POLYTONE_CONFIG_PER_CHAIN: [ChainId, PolytoneConfig][] =
  SUPPORTED_CHAINS.map(({ chainId, polytone: polytone = {} }) => [
    chainId as ChainId,
    polytone,
  ])

export const VALENCE_SUPPORTED_CHAINS = SUPPORTED_CHAINS.filter(
  ({ valence }) => valence
).map(({ chainId }) => chainId as ChainId)

export type ChainEndpoints = {
  rpc?: string
  rest?: string
  grpc?: string
}

/**
 * Preferred RPC and REST endpoints per chain. Deployments can override them
 * with `NEXT_PUBLIC_CHAIN_ENDPOINTS` (see `CHAIN_ENDPOINTS`).
 */
const DEFAULT_CHAIN_ENDPOINTS: Partial<
  Record<
    ChainId,
    {
      rpc: string
      rest: string
      grpc?: string
    }
  >
> = {
  [ChainId.JunoMainnet]: {
    rpc: 'https://juno-rpc.polkachu.com',
    rest: 'https://juno-api.polkachu.com',
  },
  [ChainId.JunoTestnet]: {
    rpc: 'https://juno-testnet-rpc.polkachu.com',
    rest: 'https://juno-testnet-api.polkachu.com',
  },
  [ChainId.OsmosisMainnet]: {
    rpc: 'https://osmosis-rpc.publicnode.com',
    rest: 'https://osmosis-rest.publicnode.com',
  },
  [ChainId.OsmosisTestnet]: {
    rpc: 'https://osmosis-testnet-rpc.polkachu.com',
    rest: 'https://osmosis-testnet-api.polkachu.com',
  },
  // [ChainId.StargazeMainnet]: {
  //   rpc: 'https://stargaze-rpc.polkachu.com',
  //   rest: 'https://stargaze-api.polkachu.com',
  // },
  // [ChainId.StargazeTestnet]: {
  //   rpc: 'https://stargaze-testnet-rpc.polkachu.com',
  //   rest: 'https://stargaze-testnet-api.polkachu.com',
  // },
  [ChainId.NeutronMainnet]: {
    rpc: 'https://rpc.neutron.solva.solutions:443',
    rest: 'https://rest.neutron.solva.solutions:443',
    grpc: 'grpc.neutron.solva.solutions:443',
  },
  [ChainId.NeutronTestnet]: {
    rpc: 'https://rpc-lb-pion.ntrn.tech',
    rest: 'https://rest-lb-pion.ntrn.tech',
  },
  [ChainId.CosmosHubMainnet]: {
    rpc: 'https://cosmos-rpc.polkachu.com',
    rest: 'https://cosmos-api.polkachu.com',
  },
  [ChainId.CosmosHubProviderTestnet]: {
    rpc: 'https://cosmos-testnet-rpc.polkachu.com',
    rest: 'https://cosmos-testnet-api.polkachu.com',
  },
  [ChainId.TerraMainnet]: {
    rpc: 'https://rpc.phoenix-foundation.dev',
    rest: 'https://lcd.phoenix-foundation.dev',
  },
  [ChainId.TerraClassicMainnet]: {
    rpc: 'https://terra-classic-rpc.publicnode.com',
    rest: 'https://terra-classic-lcd.publicnode.com',
  },
  [ChainId.MigalooMainnet]: {
    rpc: 'https://migaloo-rpc.polkachu.com',
    rest: 'https://migaloo-api.polkachu.com',
  },
  [ChainId.MigalooTestnet]: {
    rpc: 'https://migaloo-testnet-rpc.polkachu.com',
    rest: 'https://migaloo-testnet-api.polkachu.com',
  },
  [ChainId.KujiraMainnet]: {
    rpc: 'https://kujira-rpc.publicnode.com',
    rest: 'https://kujira-rest.publicnode.com',
  },
  [ChainId.KujiraTestnet]: {
    rpc: 'https://kujira-testnet-rpc.polkachu.com',
    rest: 'https://kujira-testnet-api.polkachu.com',
  },
  [ChainId.ChihuahuaMainnet]: {
    rpc: 'https://chihuahua-rpc.polkachu.com',
    rest: 'https://chihuahua-api.polkachu.com',
  },
  [ChainId.OraichainMainnet]: {
    rpc: 'https://rpc.orai.io',
    rest: 'https://lcd.orai.io',
  },
  [ChainId.ArchwayMainnet]: {
    rpc: 'https://archway-rpc.polkachu.com',
    rest: 'https://archway-api.polkachu.com',
  },
  [ChainId.BitsongTestnet]: {
    rpc: 'https://rpc-testnet.explorebitsong.com',
    rest: 'https://lcd-testnet.explorebitsong.com',
  },
  [ChainId.BitsongMainnet]: {
    rpc: 'https://rpc.explorebitsong.com',
    rest: 'https://lcd.explorebitsong.com',
  },
  [ChainId.OmniflixHubMainnet]: {
    rpc: 'https://omniflix-rpc.polkachu.com',
    rest: 'https://omniflix-api.polkachu.com',
  },
  [ChainId.OmniflixHubTestnet]: {
    rpc: 'https://rpc.testnet.omniflix.network',
    rest: 'https://api.testnet.omniflix.network',
  },
  [ChainId.SecretTestnet]: {
    rpc: 'https://pulsar.rpc.secretnodes.com',
    rest: 'https://pulsar.lcd.secretnodes.com',
  },
  [ChainId.BabylonTestnet]: {
    rpc: 'https://babylon-testnet-rpc.polkachu.com',
    rest: 'https://babylon-testnet-api.polkachu.com',
  },
  [ChainId.ThorchainMainnet]: {
    rpc: 'https://gateway.liquify.com/chain/thorchain_rpc',
    rest: 'https://gateway.liquify.com/chain/thorchain_api',
  },
  [ChainId.ThorchainStagenet]: {
    rpc: 'https://stagenet-rpc.ninerealms.com',
    rest: 'https://stagenet-thornode.ninerealms.com',
  },
  [ChainId.IntergazeMainnet]: {
    rpc: 'https://rpc.intergaze-apis.com',
    rest: 'https://rest.intergaze-apis.com',
  },
  [ChainId.DaodiseoTestnet]: {
    rpc: 'https://testnet-rpc.daodiseo.chaintools.tech',
    rest: 'https://testnet-api.daodiseo.chaintools.tech',
  },
  [ChainId.KopiMainnet]: {
    rpc: 'https://rpc.kopi.money',
    rest: 'https://rest.kopi.money',
  },
  [ChainId.PryzmMainnet]: {
    rpc: 'https://pryzm-rpc.polkachu.com',
    rest: 'https://pryzm-api.polkachu.com',
  },
  [ChainId.RegenMainnet]: {
    rpc: 'https://regen-rpc.publicnode.com',
    rest: 'https://regen-lcd.publicnode.com',
  },
  [ChainId.RegenTestnet]: {
    rpc: 'https://rpc-regen-upgrade.vitwit.com',
    rest: 'https://api-regen-upgrade.vitwit.com',
  },
}

// Fail the build when an override names a chain that is not in the chain
// registry, since it would silently have no effect.
const unknownEndpointOverrideChainIds = Object.keys(
  CHAIN_ENDPOINT_OVERRIDES
).filter((chainId) => !chains.some((chain) => chain.chainId === chainId))
if (unknownEndpointOverrideChainIds.length) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_CHAIN_ENDPOINTS',
    `unknown chain IDs: ${unknownEndpointOverrideChainIds.join(', ')}.`
  )
}

// Fail the build when an override sets REST fallbacks for a chain the app
// makes no REST requests on, since they would silently have no effect.
const restFallbacksWithoutEffectChainIds = Object.entries(
  CHAIN_ENDPOINT_OVERRIDES
)
  .filter(
    ([chainId, { restFallbacks }]) =>
      restFallbacks &&
      chainId !== ChainId.SecretMainnet &&
      chainId !== ChainId.SecretTestnet
  )
  .map(([chainId]) => chainId)
if (restFallbacksWithoutEffectChainIds.length) {
  throw new EnvConfigError(
    'NEXT_PUBLIC_CHAIN_ENDPOINTS',
    `restFallbacks is set for ${restFallbacksWithoutEffectChainIds.join(
      ', '
    )}, but the app only makes REST requests on Secret Network (${
      ChainId.SecretMainnet
    }, ${ChainId.SecretTestnet}), so it would have no effect. Remove it.`
  )
}

/**
 * Preferred RPC and REST endpoints per chain: the defaults above with the
 * deployment's `NEXT_PUBLIC_CHAIN_ENDPOINTS` overrides merged over them per
 * chain. An override may set only `rpc` or only `rest`, keeping the default for
 * the other. Its `rpcFallbacks` and `restFallbacks` go to
 * `RPC_FALLBACK_ENDPOINTS` and `REST_FALLBACK_ENDPOINTS` instead, because the
 * wallet provider iterates this map.
 */
export const CHAIN_ENDPOINTS: Partial<Record<string, ChainEndpoints>> = {
  ...DEFAULT_CHAIN_ENDPOINTS,
}
Object.entries(CHAIN_ENDPOINT_OVERRIDES).forEach(([chainId, { rpc, rest }]) => {
  if (!rpc && !rest) {
    return
  }
  CHAIN_ENDPOINTS[chainId] = {
    ...CHAIN_ENDPOINTS[chainId],
    ...(rpc && { rpc }),
    ...(rest && { rest }),
  }
})

export const GAS_OVERRIDES: Partial<
  Record<
    ChainId,
    {
      amount: number
      denom: string
    }
  >
> = {
  [ChainId.KujiraTestnet]: {
    amount: 0.00125,
    denom: 'ukuji',
  },
}

// The chains not to show in the governance UI.
const NO_GOV_CHAIN_IDS = ['noble-1']

/**
 * Whether a chain has an RPC endpoint other than cosmos.directory and the chain
 * registry: a preferred RPC in `CHAIN_ENDPOINTS` or a fallback in
 * `RPC_FALLBACK_ENDPOINTS`.
 */
const hasConfiguredRpc = (chainId: string): boolean =>
  !!CHAIN_ENDPOINTS[chainId]?.rpc || !!RPC_FALLBACK_ENDPOINTS[chainId]?.length

const convertChainToBaseChainConfig = (
  chain: AnyChain
): BaseChainConfig | undefined => {
  // Skip if chain already exists in configured chains.
  if (SUPPORTED_CHAINS.some((c) => c.chainId === chain.chainId)) {
    return
  }

  // Skip if no RPC exists for chain. Can't use `getRpcsForChainId` helper
  // because that file depends on this one. Yay circular dependencies.
  if (
    !hasConfiguredRpc(chain.chainId) &&
    !(
      CHAIN_REGISTRY_ENDPOINTS_ENABLED && chain.chainRegistry?.apis?.rpc?.length
    )
  ) {
    return
  }

  let explorerUrlTemplates: BaseChainConfig['explorerUrlTemplates'] = undefined
  const explorers = chain.chainRegistry?.explorers
  if (explorers) {
    const mintscanExplorer = explorers.find(
      (explorer) =>
        explorer.kind?.toLowerCase() === 'mintscan' &&
        explorer.url?.includes('mintscan.io')
    )
    if (mintscanExplorer) {
      explorerUrlTemplates = {
        tx: mintscanExplorer.url + '/txs/REPLACE',
        gov: mintscanExplorer.url + '/proposals',
        govProp: mintscanExplorer.url + '/proposals/REPLACE',
        wallet: mintscanExplorer.url + '/account/REPLACE',
      }
    }

    if (!explorerUrlTemplates) {
      const pingPubExplorer = explorers.find(
        (explorer) =>
          explorer.kind?.toLowerCase() === 'ping.pub' &&
          // Some explorers have kind = 'ping.pub' but the wrong URL.
          explorer.url?.includes('ping.pub')
      )
      if (pingPubExplorer) {
        explorerUrlTemplates = {
          tx: pingPubExplorer.url + '/tx/REPLACE',
          gov: pingPubExplorer.url + '/gov',
          govProp: pingPubExplorer.url + '/gov/REPLACE',
          wallet: pingPubExplorer.url + '/account/REPLACE',
        }
      }
    }

    if (!explorerUrlTemplates) {
      const atomScanExplorer = explorers.find(
        (explorer) =>
          explorer.kind?.toLowerCase() === 'atomscan' &&
          explorer.url?.includes('atomscan.com')
      )
      if (atomScanExplorer) {
        explorerUrlTemplates = {
          tx: atomScanExplorer.url + '/transactions/REPLACE',
          gov: atomScanExplorer.url + '/votes',
          govProp: atomScanExplorer.url + '/votes/REPLACE',
          wallet: atomScanExplorer.url + '/accounts/REPLACE',
        }
      }
    }

    if (!explorerUrlTemplates) {
      const bigDipperExplorer = explorers.find(
        (explorer) =>
          explorer.kind?.toLowerCase() === 'bigdipper' &&
          explorer.url?.includes('bigdipper.live')
      )
      if (bigDipperExplorer) {
        explorerUrlTemplates = {
          tx: bigDipperExplorer.url + '/transactions/REPLACE',
          gov: bigDipperExplorer.url + '/proposals',
          govProp: bigDipperExplorer.url + '/proposals/REPLACE',
          wallet: bigDipperExplorer.url + '/accounts/REPLACE',
        }
      }
    }

    if (!explorerUrlTemplates) {
      const explorersGuruExplorer = explorers.find(
        (explorer) =>
          explorer.kind?.toLowerCase() === 'explorers.guru' &&
          explorer.url?.includes('explorers.guru')
      )
      if (explorersGuruExplorer) {
        explorerUrlTemplates = {
          tx: explorersGuruExplorer.url + '/transaction/REPLACE',
          gov: explorersGuruExplorer.url + '/proposals',
          govProp: explorersGuruExplorer.url + '/proposals/REPLACE',
          wallet: explorersGuruExplorer.url + '/account/REPLACE',
        }
      }
    }

    if (!explorerUrlTemplates) {
      const stakeflowExplorer = explorers.find(
        (explorer) =>
          explorer.kind?.toLowerCase() === 'stakeflow' &&
          explorer.url?.includes('stakeflow.io')
      )
      if (stakeflowExplorer) {
        explorerUrlTemplates = {
          tx: stakeflowExplorer.url + '/transactions/REPLACE',
          gov: stakeflowExplorer.url + '/proposals',
          govProp: stakeflowExplorer.url + '/proposals/REPLACE',
          wallet: stakeflowExplorer.url + '/accounts/REPLACE',
        }
      }
    }
  }

  return {
    chainId: chain.chainId,
    name: chain.chainName,
    mainnet: chain.chainRegistry?.network_type === 'mainnet',
    accentColor: '',
    noGov: NO_GOV_CHAIN_IDS.includes(chain.chainId),
    explorerUrlTemplates,
  }
}
/**
 * All configured chains. Configured chains are either supported chains, which
 * DAO DAO is deployed on, or other chains that show up in the governance UI.
 */
export let CONFIGURED_CHAINS: BaseChainConfig[] = [
  ...SUPPORTED_CHAINS,
  // Add other chains from chain registry.
  ...(TEST_ENV
    ? []
    : chains
        .flatMap((chain) => convertChainToBaseChainConfig(chain) || [])
        .sort((a, b) => a.name.localeCompare(b.name))),
]

/**
 * The chain IDs this deployment lists, routes to and offers creation on, from
 * `NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`. Undefined when every chain is enabled.
 *
 * Only enumeration honors this (see `isChainEnabled`, `getSupportedChains` and
 * `getConfiguredChains`). `SUPPORTED_CHAINS`, `CONFIGURED_CHAINS` and lookups by
 * chain ID still include every chain so cross-chain accounts of a served DAO
 * keep working when their chain is not enabled.
 */
export const ENABLED_CHAIN_IDS: ReadonlySet<string> | undefined =
  SUPPORTED_CHAIN_ID_ALLOWLIST && new Set(SUPPORTED_CHAIN_ID_ALLOWLIST)

// With NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none, a chain the deployment serves
// needs a configured RPC, or nothing could reach it. Checked before the unknown
// chain check below so a registry-only chain in the allowlist gets this message.
if (!CHAIN_REGISTRY_ENDPOINTS_ENABLED && !TEST_ENV) {
  const servedChainIds =
    SUPPORTED_CHAIN_ID_ALLOWLIST ??
    SUPPORTED_CHAINS.filter((c) => c.mainnet === MAINNET).map((c) => c.chainId)
  const chainIdsWithoutRpc = servedChainIds.filter(
    (chainId) =>
      chains.some((chain) => chain.chainId === chainId) &&
      !hasConfiguredRpc(chainId)
  )
  if (chainIdsWithoutRpc.length) {
    throw new EnvConfigError(
      'NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS',
      `these served chains have no configured RPC: ${chainIdsWithoutRpc.join(
        ', '
      )}. Add them to NEXT_PUBLIC_CHAIN_ENDPOINTS or leave them out of NEXT_PUBLIC_SUPPORTED_CHAIN_IDS.`
    )
  }
}

if (SUPPORTED_CHAIN_ID_ALLOWLIST && !TEST_ENV) {
  const allowlist = SUPPORTED_CHAIN_ID_ALLOWLIST
  const unknownChainIds = allowlist.filter(
    (chainId) => !CONFIGURED_CHAINS.some((c) => c.chainId === chainId)
  )
  if (unknownChainIds.length) {
    throw new EnvConfigError(
      'NEXT_PUBLIC_SUPPORTED_CHAIN_IDS',
      `unknown chain IDs: ${unknownChainIds.join(', ')}.`
    )
  }

  if (
    !SUPPORTED_CHAINS.some(
      (c) => c.mainnet === MAINNET && allowlist.includes(c.chainId)
    )
  ) {
    throw new EnvConfigError(
      'NEXT_PUBLIC_SUPPORTED_CHAIN_IDS',
      `none of ${allowlist.join(', ')} is a chain DAO DAO supports on ${
        MAINNET ? 'mainnet' : 'testnet'
      } (NEXT_PUBLIC_MAINNET=${MAINNET}).`
    )
  }
}

/**
 * Add a chain to the chains list and configured chains.
 *
 * For use in testing.
 */
export const _addChain = ({
  chain,
  rpcEndpoint,
  restEndpoint,
}: {
  chain: Chain | AnyChain
  rpcEndpoint: string
  restEndpoint: string
}) => {
  const anyChain =
    'chain_id' in chain ? convertChainRegistryChainToAnyChain(chain) : chain

  // Remove any existing chain with the same chain ID or name.
  const indexOfChain = chains.findIndex(
    (c) => c.chainId !== anyChain.chainId && c.chainName !== anyChain.chainName
  )
  if (indexOfChain !== -1) {
    chains.splice(indexOfChain, 1)
  }

  const indexOfConfiguredChain = CONFIGURED_CHAINS.findIndex(
    (c) => c.chainId !== anyChain.chainId && c.name !== anyChain.chainName
  )
  if (indexOfConfiguredChain !== -1) {
    CONFIGURED_CHAINS.splice(indexOfConfiguredChain, 1)
  }

  const indexOfSupportedChain = SUPPORTED_CHAINS.findIndex(
    (c) => c.chainId !== anyChain.chainId && c.name !== anyChain.chainName
  )
  if (indexOfSupportedChain !== -1) {
    SUPPORTED_CHAINS.splice(indexOfSupportedChain, 1)
  }

  // Add the new chain.
  chains.push(anyChain)
  const baseChainConfig = convertChainToBaseChainConfig(anyChain)
  if (baseChainConfig) {
    CONFIGURED_CHAINS.push(baseChainConfig)
  }

  // Set preferred RPC and REST endpoints.
  CHAIN_ENDPOINTS[anyChain.chainId] = {
    rpc: rpcEndpoint,
    rest: restEndpoint,
  }
}

/**
 * Add a supported chain.
 *
 * For use in testing.
 */
export const _addSupportedChain = ({
  chain,
  version,
  factoryContractAddress,
  explorerUrl,
}: {
  chain: Chain | AnyChain
  version: ContractVersion
  factoryContractAddress: string
  explorerUrl: string
}): SupportedChainConfig => {
  const anyChain =
    'chain_id' in chain ? convertChainRegistryChainToAnyChain(chain) : chain

  const baseExplorerUrl = `${explorerUrl}/${anyChain.chainId}`

  // Remove any existing chain with the same chain ID or name.
  SUPPORTED_CHAINS = SUPPORTED_CHAINS.filter(
    (c) => c.chainId !== anyChain.chainId && c.name !== anyChain.chainName
  )

  const config = convertConfiguredChainToSupportedChain({
    chainId: anyChain.chainId,
    name: anyChain.chainName,
    mainnet: false,
    indexer: SupportedChainIndexerMode.None,
    accentColor: '',
    factoryContractAddress,
    explorerUrlTemplates: {
      tx: `${baseExplorerUrl}/tx/REPLACE`,
      gov: `${baseExplorerUrl}/gov`,
      govProp: `${baseExplorerUrl}/gov/REPLACE`,
      wallet: `${baseExplorerUrl}/account/REPLACE`,
    },
    latestVersion: version,
  })

  // Add to supported chains.
  SUPPORTED_CHAINS.push(config)

  return config
}
