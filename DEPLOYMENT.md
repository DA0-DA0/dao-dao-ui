# Deploying DAO DAO UI

This guide takes you from nothing to a running DAO DAO UI on your own domain,
serving the chains you choose, configured only through environment variables.
It is written so that a person or an AI agent can follow it step by step.

If you are an AI agent: work through the sections in order. Do not guess any
value marked **ask the human** in [section 2](#2-inputs-to-gather); ask for it.
Every command is meant to be run from the repository root unless a step says
otherwise.

Contents:

1. [What you are deploying](#1-what-you-are-deploying)
2. [Inputs to gather](#2-inputs-to-gather)
3. [Create the accounts](#3-create-the-accounts)
4. [Write the environment file](#4-write-the-environment-file)
5. [Deploy on Vercel](#5-deploy-on-vercel)
6. [Deploy on a Node.js host](#6-deploy-on-a-nodejs-host)
7. [Verify the deployment](#7-verify-the-deployment)
8. [Operate it](#8-operate-it)
9. [Reference](#9-reference)

## 1. What you are deploying

The repository contains two Next.js apps:

- `apps/dapp`: the full DAO DAO app (what runs at https://daodao.zone). This is
  what most operators deploy.
- `apps/sda`: the single DAO app, which shows one DAO (what runs at
  https://dao.daodao.zone). See [SDA differences](#sda-differences).

Both need a **Node.js server**. A static export is not supported: pages are
rendered on the server and regenerated in the background, `/api/revalidate`
refreshes cached pages, and the upload routes (`/api/uploadImage`,
`/api/uploadFile`, `/api/uploadJson`, `/api/uploadNft`, `/api/uploadStatus`)
run on the server.

With no configuration beyond the network and domain, a deployment still uses
infrastructure that DAO DAO runs for daodao.zone: the indexer and websocket,
the IPFS gateway and the image proxy. Each of these is a choice in [section 2](#2-inputs-to-gather). DAO DAO does not guarantee that
its services are available to other deployments, so for each one decide whether
to keep it, run your own, or turn it off.

Error reporting (Sentry) is only turned on for DAO DAO's own deployments
(sites on daodao.zone and its subdomains). Every other deployment sends no
errors to Sentry, and there is nothing to configure.

Analytics (Plausible) works the same way by default: only DAO DAO's own
deployments report page views, into DAO DAO's analytics. Every other deployment
sends no analytics unless you set `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` to your own
Plausible site, together with `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC` and
`NEXT_PUBLIC_PLAUSIBLE_API` for your Plausible host (for example
`https://plausible.io/js/script.js` and `https://plausible.io/api/event`).
`none` always turns analytics off.

`NEXT_PUBLIC_*` variables are inlined into the app when it is built. Changing
one needs a rebuild and redeploy. Variables without that prefix are read by the
server while it runs.

## 2. Inputs to gather

Collect every value below before you start. The last column is the variable the
answer becomes (details in the [variable reference](#variable-reference)).

**Ask the human** for every row marked so. Do not guess them: they decide
which chains and users the deployment serves and which accounts it bills to.

### Required

| Input                                   | What it is                                                                                       | Ask the human? | Default if skipped                                                        | Where to get it                   | Variable                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ | -------------- | ------------------------------------------------------------------------- | --------------------------------- | --------------------------------------------------------------------- |
| Public domain                           | The URL users open, with `https://` and no trailing slash                                        | Yes            | none, required                                                            | Your DNS                          | `NEXT_PUBLIC_SITE_URL`                                                |
| Network                                 | Mainnet or testnet chains                                                                        | Yes            | none, required                                                            | Your decision                     | `NEXT_PUBLIC_MAINNET` (`true` or `false`)                             |
| Chains to serve                         | Chain IDs from the [supported chain table](#supported-chains), separated by commas               | Yes            | Every supported chain of the network                                      | Your decision                     | `NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`                                     |
| RPC and REST address per served chain   | Nodes the app and users' browsers query                                                          | Yes            | Public nodes built into the app (for example Polkachu for the Cosmos Hub) | A node provider or your own nodes | `NEXT_PUBLIC_CHAIN_ENDPOINTS`, `NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS` |
| WalletConnect project ID                | Lets mobile wallets connect                                                                      | Yes            | DAO DAO's project, which only works on DAO DAO's domains                  | [3.1](#31-walletconnect-reown)    | `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`                                |
| Upload storage provider and credentials | Where uploaded images and files are pinned to IPFS: `filebase`, `s3`, `pinata`, `kubo` or `none` | Yes            | Uploads turned off                                                        | [3.2](#32-upload-storage)         | `UPLOAD_PROVIDER` and the provider's variables                        |
| Web3Auth (email and social login)       | Whether to offer Google, Apple, Discord and Twitter login, and the client ID and network         | Yes            | Not offered                                                               | [3.3](#33-web3auth-optional)      | `NEXT_PUBLIC_WEB3AUTH_CLIENT_ID`, `NEXT_PUBLIC_WEB3AUTH_NETWORK`      |

About RPC and REST nodes: every chain in the supported chain table except
Terra, Terra Classic and Regen runs without an indexer, so DAO pages, proposal
lists and votes are read from the chain by **each user's browser**. Your nodes
therefore need:

- CORS that allows your site's origin (or `*`) on both RPC and REST.
- Capacity for many browsers at once. A busy DAO page makes dozens of RPC
  queries. Public nodes rate-limit, which shows up as slow or failing pages.
- HTTPS.

If the RPC you give fails, read queries and wallet transactions fall back to
free public endpoints built into the app, then
`https://rpc.cosmos.directory/<chain name>`, then the chain registry, up to six
endpoints in all. To use your own fallbacks instead, list them in
`rpcFallbacks` for the chain:

```bash
NEXT_PUBLIC_CHAIN_ENDPOINTS='{"cosmoshub-4":{"rpc":"https://rpc.example.org","rest":"https://rest.example.org","rpcFallbacks":["https://rpc2.example.org","https://rpc3.example.org"]}}'
```

- The order is your `rpc`, your fallbacks in the order written,
  cosmos.directory, then the chain registry. Your list replaces the built-in
  free fallbacks for that chain; `[]` removes them without adding any.
- At most five fallbacks per chain. To stop using cosmos.directory and the
  chain registry, see [Use only your own nodes](#use-only-your-own-nodes).
- An entry may set only `rpcFallbacks`, keeping the built-in preferred RPC.
- Fallbacks apply to read queries and wallet transactions. For a transaction,
  the account lookup, gas estimate and the wait for confirmation move to the
  next endpoint like any query. The signed transaction itself is sent to one
  node. It only goes to the next one when the first answers HTTP 429 (rate
  limited), which means it never reached the node. After any other failure
  (an error status, a timeout, no answer) the app reports the error and does
  not send it again, because the node may have accepted it.

The app only makes REST requests on Secret Network (`secret-4` and
`pulsar-3`), for contract queries and transactions. On every other chain the
`rest` address is only handed to wallets.

On Secret Network, if the REST endpoint you give is rate-limited, down or
does not answer within 30 seconds, a contract query runs again on the next
endpoint: your `restFallbacks` for the chain, then
`https://rest.cosmos.directory/<chain name>`, then the chain registry, up to
six endpoints in all. A query is tried at most five times, and an endpoint that
failed is skipped for a while (half a second, doubling up to eight seconds).

```bash
NEXT_PUBLIC_CHAIN_ENDPOINTS='{"pulsar-3":{"rpc":"https://rpc.example.org","rest":"https://rest.example.org","restFallbacks":["https://rest2.example.org","https://rest3.example.org"]}}'
```

- The order is your `rest` (else the built-in one, if the chain has one), your
  `restFallbacks` in the order written, cosmos.directory, then the chain
  registry. The app has no built-in REST fallbacks.
- At most five fallbacks per chain; `[]` is allowed and adds none. Five
  fallbacks after a `rest` (yours or `pulsar-3`'s built-in one) fill the list,
  so no public endpoint is used for contract queries. `secret-4` has no
  built-in `rest`, so without your own `rest` the public endpoints still follow
  five fallbacks; to stop using them, see
  [Use only your own nodes](#use-only-your-own-nodes).
- An entry may set only `restFallbacks`, keeping the built-in `rest`.
- `restFallbacks` is only accepted for `secret-4` and `pulsar-3`. On any other
  chain it would have no effect, so it stops the build.
- Fallbacks apply to contract queries. A transaction only uses the first
  endpoint in that order and is never sent again. On `secret-4` with only
  `restFallbacks` set, that is your first fallback.

#### Use only your own nodes

Set `NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none` to stop the app from using
cosmos.directory (`rpc.cosmos.directory` and `rest.cosmos.directory`, a proxy
in front of the chain registry's nodes) and the public nodes listed in the
chain registry, for RPC and for REST. Unset keeps them at the end of the list.
Any other value stops the build.

- Each chain's RPC list is then its `rpc` followed by its fallbacks only. The
  endpoints built into the app stay in use for any chain you do not give an
  entry; to use only your own nodes for a chain, set its `rpc`, `rest` and
  `rpcFallbacks` (`[]` for none):

  ```bash
  NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none
  NEXT_PUBLIC_CHAIN_ENDPOINTS='{"cosmoshub-4":{"rpc":"https://rpc.example.org","rest":"https://rest.example.org","rpcFallbacks":[]}}'
  ```

- Every chain in the [supported chain table](#supported-chains) has a built-in
  RPC and REST endpoint. A chain you name in `NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`
  that has neither a built-in nor a configured RPC stops the build.
- Other chains the DAOs you serve touch (cross-chain accounts, other chains'
  governance pages) need an entry too, or they stop working: the app shows an
  error that no endpoint is configured for the chain. Chains reached only
  through the chain registry, such as Stargaze and Secret Network mainnet, are
  then left out of the chain governance list.
- Secret Network also needs `rest` or `restFallbacks`, because contracts
  there are run through REST. Its REST list is then exactly your `rest` (or
  the built-in one) followed by your `restFallbacks`.
- Wallet apps such as Keplr query their own nodes; this setting only covers
  what the app itself calls.

### Optional

| Input                          | What it is                                                                                                                                                                   | Ask the human?              | Default if skipped                                                                | Where to get it                                  | Variable                                                                                        |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Indexer                        | DAO DAO's indexer speeds up the chains that use it (Terra, Terra Classic, Regen) and powers home page stats. Keep it, point at your own, or turn it off                      | Recommended                 | DAO DAO's indexer                                                                 | Your decision                                    | `NEXT_PUBLIC_INDEXER_URL`, `NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS`                             |
| Your own indexer for a chain   | Turns on the indexer for a chain DAO DAO does not index (for example the Cosmos Hub), using an indexer you run. See [3.4](#34-your-own-indexer-for-a-chain-optional)         | No                          | None                                                                              | [3.4](#34-your-own-indexer-for-a-chain-optional) | `NEXT_PUBLIC_CHAIN_INDEXERS`                                                                    |
| Websocket                      | Live updates of proposals and votes, from the indexer's websocket server                                                                                                     | No                          | DAO DAO's websocket while the indexer is on                                       | Your decision                                    | `NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST`, `_APP_KEY`, `_PORT`                                       |
| IPFS gateway                   | Loads `ipfs://` images and metadata                                                                                                                                          | Recommended                 | `https://ipfs.daodao.zone/ipfs/PATH`                                              | [3.2](#32-upload-storage)                        | `NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE`                                                             |
| Per-file upload limit          | Largest upload in megabytes                                                                                                                                                  | No                          | `3`                                                                               | Your decision (stay under 4 on Vercel)           | `NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB`                                                           |
| Upload login                   | Require a wallet login (a profile service token) for every upload                                                                                                            | Yes, if uploads are on      | Anyone who can reach the site can upload                                          | [3.2](#protect-your-uploads)                     | `UPLOAD_AUTH`                                                                                   |
| Upload rate limits             | Most uploads per window per IP address and profile, and overall                                                                                                              | Yes, if uploads are on      | No limit                                                                          | [3.2](#protect-your-uploads)                     | `UPLOAD_RATE_LIMIT_*`                                                                           |
| Image proxy                    | Proxies non-IPFS images                                                                                                                                                      | No                          | `https://img-proxy.daodao.zone/?url=URL`                                          | Your decision; `none` loads images directly      | `NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE`                                                              |
| Fallback link for other chains | Where the "chain not supported" page sends users                                                                                                                             | No                          | `https://daodao.zone` (mainnet) or `https://testnet.daodao.zone`                  | Your decision; `none` hides the link             | `NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL`                                                    |
| Analytics                      | Your own Plausible site, to collect page views                                                                                                                               | If you want analytics       | Off                                                                               | https://plausible.io                             | `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`, `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC`, `NEXT_PUBLIC_PLAUSIBLE_API` |
| Iframe parents                 | Sites allowed to embed this app with wallet access                                                                                                                           | No                          | daodao.zone, dao.daodao.zone, app.osmosis.zone, localhost:3000 (plus your domain) | Your decision                                    | `NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS`                                                     |
| Source repository              | The public repository linked from the footer together with the deployed commit. If you changed the code, this must be your own public source (the code is AGPL-3.0 licensed) | Yes, if the code is changed | `https://github.com/DA0-DA0/dao-dao-ui`                                           | Your fork's public URL                           | `NEXT_PUBLIC_SOURCE_REPOSITORY_URL`                                                             |

### Optional services

For each service choose **keep** (use the instance DAO DAO runs; availability to
other deployments is not guaranteed), **self-host** (run the open-source service
and set its URL), or **off** (leave the variable empty or set `none`; the
feature is hidden and no request is sent). Creating a DAO, viewing a DAO,
proposing, voting and executing work with every service off.

| Service                  | What turns off                                                                                                                                                                                     | DAO DAO instance                                                       | Source                                                        | Variables                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------- |
| Profiles (PFPK)          | Profile names and pictures, profile editing, linked wallets. Also turns off key-value storage, notifications, the Discord notifier and retroactive compensation, which sign in with profile tokens | `https://pfpk.daodao.zone`                                             | https://github.com/DA0-DA0/pfpk                               | `NEXT_PUBLIC_PFPK_API_BASE`                             |
| Key-value storage (KVPK) | Following DAOs, saved transactions, hidden balances                                                                                                                                                | `https://kvpk.daodao.zone`                                             | https://github.com/DA0-DA0/kvpk                               | `NEXT_PUBLIC_KVPK_API_BASE`                             |
| Notifications inbox      | Notifications page and bell                                                                                                                                                                        | `https://inbox.daodao.zone`                                            | https://github.com/DA0-DA0/inbox-cf-worker                    | `NEXT_PUBLIC_INBOX_API_BASE`                            |
| Web push                 | Browser push notifications (needs the inbox)                                                                                                                                                       | The inbox's public key, in `apps/dapp/.env.mainnet`                    | same as inbox                                                 | `NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY`                       |
| Discord notifier         | Discord alerts for new proposals                                                                                                                                                                   | `https://discord-notifier.daodao.zone`                                 | https://github.com/DA0-DA0/discord-notifier-cf-worker         | `NEXT_PUBLIC_DISCORD_NOTIFIER_API_BASE`                 |
| Search                   | DAO and proposal search (Meilisearch); only used on indexed chains                                                                                                                                 | `https://search.indexer.zone` with the key in `apps/dapp/.env.mainnet` | Meilisearch                                                   | `NEXT_PUBLIC_SEARCH_HOST`, `NEXT_PUBLIC_SEARCH_API_KEY` |
| Retroactive compensation | The retroactive compensation DAO module                                                                                                                                                            | `https://retroactive-compensation.daodao.zone`                         | https://github.com/DA0-DA0/retroactive-compensation-cf-worker | `NEXT_PUBLIC_RETROACTIVE_COMPENSATION_API_BASE`         |
| Kado                     | Buying USDC with fiat                                                                                                                                                                              | needs your own Kado API key                                            | https://docs.kado.money                                       | `NEXT_PUBLIC_KADO_API_KEY`                              |
| Average color            | Accent color taken from DAO images                                                                                                                                                                 | `https://fac.withoutdoing.com/URL`                                     | third party                                                   | `NEXT_PUBLIC_FAST_AVERAGE_COLOR_API_TEMPLATE`           |
| Image proxy              | Listed above                                                                                                                                                                                       |                                                                        |                                                               | `NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE`                      |

## 3. Create the accounts

### 3.1 WalletConnect (Reown)

Required for every deployment. WalletConnect lets mobile wallets (Keplr, Leap
and others) connect by QR code, and its projects only accept the domains you
allow.

1. Sign in at https://dashboard.reown.com and create a project (any product
   type that gives a project ID).
2. In the project's settings, add your domain from `NEXT_PUBLIC_SITE_URL` to the
   allowed domains. Add `localhost` too if you will test locally.
3. Copy the project ID into `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`.

Docs: https://docs.reown.com

### 3.2 Upload storage

Uploads store DAO images, proposal attachments, NFT metadata and shared
proposal drafts on IPFS. Pick one provider, or `none` to turn uploads off (the
app then says uploads are not available; everything else works).

Only Filebase has been used in production. The other providers follow their
documented APIs and are covered by unit tests, but have not been tested against
the real services.

**Filebase (`filebase`)**, what daodao.zone uses:

1. Create an account at https://filebase.com.
2. Create a bucket with the IPFS storage network.
3. Create an access key pair under Access Keys.
4. Set `FILEBASE_ACCESS_KEY_ID`, `FILEBASE_SECRET_ACCESS_KEY` and
   `FILEBASE_BUCKET`. `UPLOAD_PROVIDER` can stay unset; all three values select
   Filebase.

Docs: https://docs.filebase.com

**Other S3-compatible IPFS services (`s3`)**, for example 4EVERLAND:

1. Create a bucket that pins to IPFS and an access key pair.
2. Find which object metadata key holds the CID. 4EVERLAND documents
   `ipfs-hash` (https://docs.4everland.org/storage/bucket/bucket-api-s3-compatible).
3. Set `UPLOAD_PROVIDER=s3`, `UPLOAD_S3_ENDPOINT`, `UPLOAD_S3_BUCKET`,
   `UPLOAD_S3_ACCESS_KEY_ID`, `UPLOAD_S3_SECRET_ACCESS_KEY`, and
   `UPLOAD_S3_CID_METADATA_KEY` if it is not `cid`. `UPLOAD_S3_REGION` defaults
   to `us-east-1`.

The app reads the CID from the `x-amz-meta-<key>` response header of the
upload and, if it is missing, from the object's metadata.

**Pinata (`pinata`)**:

1. Create an account at https://pinata.cloud.
2. Create an API key that can upload files and copy its JWT.
3. Set `UPLOAD_PROVIDER=pinata` and `UPLOAD_PINATA_JWT`.

Files are uploaded to Pinata's public IPFS network. Docs:
https://docs.pinata.cloud/api-reference/endpoint/upload-a-file

**Your own IPFS node (`kubo`)**:

1. Run a Kubo node (https://docs.ipfs.tech/install/command-line/) on the same
   machine or private network as the app server.
2. Keep the RPC API (port 5001) private. Anyone who can reach it controls the
   node. Never expose it to the internet.
3. Set `UPLOAD_PROVIDER=kubo` and `UPLOAD_KUBO_API_URL`, for example
   `http://127.0.0.1:5001`. If you put an authenticating proxy in front of it,
   set `UPLOAD_KUBO_AUTHORIZATION` to the full `Authorization` header value.

Docs: https://docs.ipfs.tech/reference/kubo/rpc/

**IPFS gateway.** Content is shown through the gateway in
`NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE`. The gateway must serve content pinned by
anyone, not only your own uploads, because existing DAOs' images point at
content DAO DAO and others pinned. Dedicated gateways from storage providers
often only serve your own content by default; check before using one. Options:
keep DAO DAO's gateway (the default), use a public gateway, or run the gateway
of your own Kubo node behind HTTPS. The value is either a template containing
`PATH` (`https://gateway.example.org/ipfs/PATH`) or a gateway URL
(`https://gateway.example.org`), which becomes `https://gateway.example.org/ipfs/PATH`.

#### Protect your uploads

Without protection, anyone who can reach your site can store files in your
storage account through `/api/upload*`. Two server-side settings, both off
when unset, guard the four upload routes. Turn on both: a wallet costs nothing
to create, so the login identifies and slows an abuser, and the rate limits
bound the damage.

**Require a wallet login (`UPLOAD_AUTH=pfpk`).** Every upload must carry a
profile service token issued for your site's hostname (from
`NEXT_PUBLIC_SITE_URL`). The server checks it with the profile service's
`/auth` route. For users:

- a connected wallet that logged in to its profile in the last two weeks
  uploads as before, with no prompt;
- otherwise the first upload asks the wallet to sign the free, off-chain
  "DAO DAO Profile | Login" message once, which lasts two weeks;
- with no wallet connected, upload fields and buttons show "Log in to upload
  files." before a file is picked, and clicking it opens the wallet login;
- the token creator's automatic metadata upload never prompts; without a login
  the token is created without image metadata.

It requires the profile service (`NEXT_PUBLIC_PFPK_API_BASE` not `none`) and a
URL in `NEXT_PUBLIC_SITE_URL`; otherwise uploads are turned off with an error in
the server log. Uploads answer 503 while the profile service cannot be reached.
Login checks are cached for 5 minutes, so a token invalidated in the profile
settings keeps working for uploads for up to 5 minutes.

**Rate limits.** `UPLOAD_RATE_LIMIT_MAX` is the most upload requests per window
from one IP address and, with `UPLOAD_AUTH`, from one profile.
`UPLOAD_RATE_LIMIT_GLOBAL_MAX` is the most from everyone together.
`UPLOAD_RATE_LIMIT_WINDOW_SECONDS` sets the window (default 600, at most 86400).
Each window starts at its first request, and IPv6 addresses count per /64.
Refused requests answer 429 with a `Retry-After` header and do not use the
overall budget. When the overall limit is reached, uploads stop for everyone
until the window ends.

```bash
UPLOAD_AUTH=pfpk
UPLOAD_RATE_LIMIT_MAX=30
UPLOAD_RATE_LIMIT_GLOBAL_MAX=2000
```

The counters live in the memory of the server process. They are exact on one
Node.js server, and reset when it restarts. On Vercel each function instance
counts separately, so a client that reaches several instances gets several
budgets. For a hard limit add one at the platform or proxy as well:

- **Vercel**: in the project, open Firewall, Configure, New Rule: Request Path
  starts with `/api/upload`, action Rate Limit, fixed window, keyed by IP
  address. Rate limit rules are available on every plan, with one rule per
  project on Hobby; see
  https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting for current
  limits and pricing.
- **nginx**: next to the `location /` of the
  [section 6](#6-deploy-on-a-nodejs-host) example:

  ```nginx
  # In the http block:
  limit_req_zone $binary_remote_addr zone=uploads:10m rate=30r/m;

  # In the server block:
  location /api/upload {
    limit_req zone=uploads burst=10 nodelay;
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
  ```

**Client address (`UPLOAD_RATE_LIMIT_IP_HEADER`).** The limits need the real
client address. On Vercel, `x-forwarded-for` is used automatically. Behind one
proxy that sets a forwarding header (the nginx example in section 6 sets
`X-Forwarded-For`), set the header's name; the last address in it is used,
because that is the one your proxy wrote. Behind Cloudflare, use
`cf-connecting-ip` only if your server accepts traffic from Cloudflare alone.
With no proxy, leave it unset so the connection's address is used: a client can
put any value in a forwarding header your proxy does not overwrite.

### 3.3 Web3Auth (optional)

Web3Auth offers Google, Apple, Discord and Twitter login. Leave
`NEXT_PUBLIC_WEB3AUTH_CLIENT_ID` empty to hide these options.

1. Sign in at https://dashboard.web3auth.io and create a project. New projects
   use a Sapphire network (`sapphire_mainnet` for production).
2. Add your domain to the project's allowed origins.
3. Set `NEXT_PUBLIC_WEB3AUTH_CLIENT_ID` to the client ID and
   `NEXT_PUBLIC_WEB3AUTH_NETWORK` to the project's network.

Accepted network values: `sapphire_mainnet`, `sapphire_devnet`, `mainnet`,
`testnet`, `cyan`, `aqua`, `celeste`. Unset means `cyan` on mainnet and
`testnet` on testnet (DAO DAO's legacy projects). The bundled Web3Auth SDK
accepts the Sapphire values; login with a new Sapphire project has not been
tested end to end.

Docs: https://web3auth.io/docs

### 3.4 Your own indexer for a chain (optional)

Chains whose indexer is `none` in the [supported chain table](#supported-chains)
are read from the chain by each user's browser. If you run your own indexer for
such a chain, the app can use it instead: DAO, proposal and vote lists and
history load from the indexer, and the chain appears on `/status`. You can do
the same for a chain DAO DAO indexes, to use your indexer instead of DAO DAO's.

**Software.** The app speaks the API of Argus
(https://github.com/NoahSaso/argus), the indexer DAO DAO runs. Pick the mode
from the parts of Argus you run:

- `tx`: the listener, which reads blocks and transactions from an RPC. This is
  the mode Terra, Terra Classic and Regen use with DAO DAO's indexer.
- `all`: the tracer as well, which needs your own node started with
  `--trace-store` and indexes contract state. No built-in chain uses `all`
  today, so it is less exercised than `tx`; test your DAOs' pages before you
  rely on it.

**What the app expects from the URL.** `url` is the base of that chain's
indexer API, with no chain ID added by the app:

- `GET <url>/up` answers 200 when caught up and 412 when behind, with JSON
  containing `caughtUp`.
- `GET <url>/<type>/<address>/<formula>` answers formula queries.
- CORS allows your site's origin, because users' browsers call it directly.
- No credentials: the app sends none. If your indexer needs an API key, put a
  proxy in front that adds it, as DAO DAO does with
  https://github.com/DA0-DA0/indexer-proxy. A single Argus instance serves one
  chain at its root; behind a proxy that routes by chain ID, as DAO DAO's
  does, the URL ends with the chain ID (`https://indexer.example.org/cosmoshub-4`).

**Setting.** One line of JSON keyed by chain ID; `mode` and `url` are both
required:

```bash
NEXT_PUBLIC_CHAIN_INDEXERS='{"cosmoshub-4":{"mode":"tx","url":"https://indexer.example.org"}}'
```

How it combines with the other indexer settings:

| Configuration for a chain                               | Indexer used                                                  |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| Listed in `NEXT_PUBLIC_CHAIN_INDEXERS`                  | Yours, with the entry's mode                                  |
| Else listed in `NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS` | None                                                          |
| Else `NEXT_PUBLIC_INDEXER_URL=none`                     | None                                                          |
| Else                                                    | `<NEXT_PUBLIC_INDEXER_URL>/<chain ID>` with the built-in mode |

So `NEXT_PUBLIC_INDEXER_URL=none` turns DAO DAO's indexer off while chains with
their own entry keep yours. Listing a chain in both
`NEXT_PUBLIC_CHAIN_INDEXERS` and `NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS` stops
the build.

**Two services must match your indexer.**

- Websocket (live updates). Set `NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST` to a
  websocket fed by your indexer. There is one websocket per deployment, and the
  app relies on it only for chains whose indexer is run by the same party. DAO
  DAO's websocket (the default, or any host under `daodao.zone` or
  `indexer.zone`) is relied on for chains read from DAO DAO's indexer. A host
  you set yourself is treated as yours and is relied on for chains read from
  your indexer: chains with an entry in `NEXT_PUBLIC_CHAIN_INDEXERS`, or every
  chain when `NEXT_PUBLIC_INDEXER_URL` is your own. On every other chain the
  app does not wait for live events: a proposal page refreshes a few seconds
  after you vote and every 30 seconds. So a deployment that keeps DAO DAO's
  indexer for Terra and sets its own websocket works on Terra, without live
  updates there.
- Search. DAO and proposal search uses one Meilisearch host for every indexed
  chain. If search is on, your Meilisearch must hold the indexes
  `<chain ID>_daos`, `<chain ID>_proposals` and `<chain ID>_gov-proposals`;
  otherwise set `NEXT_PUBLIC_SEARCH_HOST=none`. On a chain your Meilisearch
  has no index for (for example Terra, if you keep DAO DAO's indexer for it),
  the app treats search as unavailable: the chain's DAO list and proposal
  search say so, and the command palette leaves that chain out. Other search
  errors still show an error.

**When your indexer is down or behind.** Pages that can read the chain instead
(DAO pages, proposals, votes) do so. Features that only exist on the indexer
show an error or stay hidden until it is back.

## 4. Write the environment file

1. Copy the template for the app you deploy:

   ```bash
   cp apps/dapp/.env.example apps/dapp/.env.local
   ```

2. Fill in every value from [section 2](#2-inputs-to-gather). The template is
   grouped and commented, and commented-out lines show the defaults.

3. `NEXT_PUBLIC_CHAIN_ENDPOINTS` is one line of JSON. Wrap it in single quotes
   in the file:

   ```bash
   NEXT_PUBLIC_CHAIN_ENDPOINTS='{"cosmoshub-4":{"rpc":"https://rpc.example.org","rest":"https://rest.example.org"}}'
   ```

4. Remember: `NEXT_PUBLIC_*` values are fixed at build time. Never put a secret
   in a `NEXT_PUBLIC_*` variable; storage credentials use the server-side
   `FILEBASE_*` and `UPLOAD_*` names.

Example for a Cosmos Hub-only mainnet deployment with its own RPC, Pinata
uploads and every DAO DAO service turned off:

```bash
NEXT_PUBLIC_MAINNET=true
NEXT_PUBLIC_SITE_URL=https://hub-dao.example.org
NEXT_PUBLIC_LEGACY_URL_PREFIX=https://legacy.daodao.zone
NEXT_PUBLIC_SUPPORTED_CHAIN_IDS=cosmoshub-4
NEXT_PUBLIC_CHAIN_ENDPOINTS='{"cosmoshub-4":{"rpc":"https://rpc.example.org","rest":"https://rest.example.org"}}'
NEXT_PUBLIC_INDEXER_URL=none
NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE=none
NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE=https://ipfs.io/ipfs/PATH
UPLOAD_PROVIDER=pinata
UPLOAD_PINATA_JWT=<secret>
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=<project id>
NEXT_PUBLIC_STARGAZE_GQL_INDEXER_URI=https://graphql.mainnet.stargaze-apis.com/graphql
NEXT_PUBLIC_STARGAZE_URL_BASE=https://stargaze.zone
NEXT_PUBLIC_STARGAZE_NAMES_CONTRACT=stars1fx74nkqkw2748av8j7ew7r3xt9cgjqduwn8m0ur5lhe49uhlsasszc5fhr
```

A mistake in a new setting (bad JSON, an unknown chain ID, a URL without
`http(s)://`, an allowlist with no chain of the chosen network, an indexer mode
other than `tx` or `all`, a chain with its own indexer that is also in
`NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS`, more than five `rpcFallbacks` or
`restFallbacks`, `restFallbacks` on a chain other than Secret Network, a
served chain with no RPC while `NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none`) stops
the build with a message that starts with `Invalid <VARIABLE>`.

## 5. Deploy on Vercel

1. Fork or import https://github.com/DA0-DA0/dao-dao-ui into your Vercel
   account and create a project from it.
2. In the project settings:
   - **Root Directory**: `apps/dapp` (or `apps/sda`). Keep "Include files
     outside the root directory" on; the app uses the workspace packages.
   - **Framework**: Next.js.
   - **Node.js version**: 22.x.
   - **Install Command**: `pnpm install`
   - **Build Command**: `pnpm run build` (this runs `prebuild`, which writes
     `/version.json`, the service worker and the translations).
   - **Output Directory**: leave the default.
3. Under Environment Variables, add every line of your `.env.local` for the
   Production environment (and Preview if you use previews). Mark the storage
   credentials as sensitive.
4. Deploy, then add your domain under Domains and point DNS at Vercel.

Notes:

- On Vercel preview deployments, the app uses the preview URL instead of
  `NEXT_PUBLIC_SITE_URL`, so allow `*.vercel.app` in WalletConnect if you want
  wallets on previews.
- Vercel rejects request bodies over 4.5 MB, so keep
  `NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB` at 4 or below.
- Server-side variables (`UPLOAD_*`, `FILEBASE_*`) are read at run time, but
  Vercel applies changed variables only to new deployments, so redeploy after
  changing them. The upload rate limits use `x-forwarded-for` automatically on
  Vercel.
- Vercel provides `VERCEL_GIT_COMMIT_SHA` during the build, so `/version.json`
  shows the deployed commit with no extra setting.
- CI builds the app with `NODE_OPTIONS=--max-old-space-size=8192` on a 16 GB
  machine. If a Vercel build runs out of memory, add `NODE_OPTIONS` with a
  limit that fits the build machine, or use a larger build machine.

## 6. Deploy on a Node.js host

Requirements: Linux or macOS, Node.js 22, git, about 16 GB of memory for the
build (the running server needs far less), and a reverse proxy for HTTPS.

1. Get the code:

   ```bash
   git clone https://github.com/DA0-DA0/dao-dao-ui.git
   cd dao-dao-ui
   git checkout development
   ```

2. Enable pnpm (the repository pins pnpm 10.18.3 in `package.json`):

   ```bash
   corepack enable
   pnpm --version
   ```

3. Install dependencies:

   ```bash
   pnpm install --frozen-lockfile
   ```

4. Write `apps/dapp/.env.local` as in [section 4](#4-write-the-environment-file).
   Next.js reads it from the app folder, not the repository root.

5. Build:

   ```bash
   NODE_OPTIONS=--max-old-space-size=8192 pnpm dapp build
   ```

   For the SDA use `pnpm sda build`. Always build through `pnpm dapp build`
   (or `pnpm run build` inside the app folder) so `prebuild` runs.

6. Start the server (port 3000 by default; set `PORT` to change it):

   ```bash
   PORT=3000 pnpm dapp start
   ```

7. Keep it running with a process manager, for example a systemd unit:

   ```ini
   [Unit]
   Description=DAO DAO UI
   After=network.target

   [Service]
   WorkingDirectory=/opt/dao-dao-ui
   Environment=PORT=3000
   ExecStart=/usr/bin/env pnpm dapp start
   Restart=always

   [Install]
   WantedBy=multi-user.target
   ```

8. Put a reverse proxy with HTTPS in front of it, with a request body limit
   above the upload limit. For nginx:

   ```nginx
   server {
     listen 443 ssl;
     server_name dao.example.org;
     # ssl_certificate and ssl_certificate_key from your certificate provider.
     client_max_body_size 10m;

     location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
     }
   }
   ```

To change a `NEXT_PUBLIC_*` value, edit `.env.local`, rebuild and restart. To
change a server-side value (`UPLOAD_*`, `FILEBASE_*`), edit it and
restart.

### Docker

`apps/dapp/Dockerfile` and `apps/sda/Dockerfile` build an image that runs the
app with Node.js 22. CI builds both images and checks that they start and serve
`/version.json` (the Docker workflow); it does not publish them. The build needs
the same memory as above (about 16 GB).

1. Write the build settings (the `NEXT_PUBLIC_*` values from
   [section 4](#4-write-the-environment-file)) to a file inside the repository,
   for example `apps/dapp/.env.docker`. Do not name it `.env`, `.env.local` or
   `.env.*.local`: the build context leaves those out (see `.dockerignore`) so
   local development files never end up in an image. This file is copied into
   the image, so keep secrets out of it.

2. Build from the repository root:

   ```bash
   docker build -f apps/dapp/Dockerfile \
     --build-arg ENV_FILE=apps/dapp/.env.docker \
     --build-arg GIT_COMMIT_SHA=$(git rev-parse HEAD) \
     -t dao-dao-dapp .
   ```

   For the SDA use `apps/sda/Dockerfile`.

3. Put the server-side settings (`UPLOAD_*`, `FILEBASE_*`) in a file outside
   the repository, for example `/etc/dao-dao/dapp.env`, and pass it when you
   run the image:

   ```bash
   docker run -d --restart always -p 3000:3000 \
     --env-file /etc/dao-dao/dapp.env dao-dao-dapp
   ```

   Variables passed to `docker run` take precedence over the image's env file.
   Set `PORT` to listen on another port. Put the reverse proxy from step 8 in
   front of it.

Build arguments:

| Argument             | Default                     | Meaning                                                                                                                                                                                       |
| -------------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENV_FILE`           | `apps/<app>/.env.mainnet`   | Env file for the build, relative to the repository root. It becomes `apps/<app>/.env.production` in the image. The default holds DAO DAO's own settings for daodao.zone; always pass your own |
| `GIT_COMMIT_SHA`     | empty                       | Commit shown in `/version.json` and the footer's source link. The build context has no `.git` folder, so without it the commit is `null`                                                      |
| `BUILD_NODE_OPTIONS` | `--max-old-space-size=8192` | `NODE_OPTIONS` for the build only. The default suits a 16 GB machine                                                                                                                          |

`docker-compose.yml` builds both images and passes `GIT_COMMIT_SHA` from your
shell when it is set.

## 7. Verify the deployment

Check each line after every deploy. Use testnet where a step spends funds.

| Check                      | How                                                                                                                                                                                                                                                    | Expected                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Build metadata             | Open `https://<domain>/version.json`                                                                                                                                                                                                                   | `commit` is the commit you deployed, `repository` is your source repository and `buildTime` is the build time                                              |
| Source link                | Click "Source code (<short commit>)" in the navigation footer                                                                                                                                                                                          | Opens your repository at the deployed commit                                                                                                               |
| Home page                  | Open `https://<domain>/`                                                                                                                                                                                                                               | Loads, and the chain picker lists only your chains                                                                                                         |
| Chain home                 | Open `https://<domain>/<chain name>` for each served chain (for example `/cosmos`, from the [supported chain table](#supported-chains))                                                                                                                | Loads the chain's governance and DAOs                                                                                                                      |
| A DAO on each served chain | Open `https://<domain>/dao/<DAO address>`                                                                                                                                                                                                              | DAO page loads with its treasury and proposals                                                                                                             |
| Filtered-out chain         | Only with an allowlist: open a DAO on a chain you did not list, for example this Juno DAO when Juno is not served: `https://<domain>/dao/juno10h0hc64jv006rr8qy0zhlu4jsxct8qwa0vtaleayh0ujz0zynf2s2r7v8q`                                              | "Chain not supported" page, with a link to the fallback URL unless it is `none`                                                                            |
| Desktop wallet             | Connect Keplr or Leap from the browser extension                                                                                                                                                                                                       | Connects and shows your address                                                                                                                            |
| Mobile wallet              | Choose a mobile wallet and scan the WalletConnect QR code                                                                                                                                                                                              | Connects. A failure here usually means the domain is not allowed in your WalletConnect project                                                             |
| Upload status              | Open `https://<domain>/api/uploadStatus`                                                                                                                                                                                                               | `{"enabled":true}`, or `false` if you chose `none`. With `UPLOAD_AUTH=pfpk` it also shows `"auth":{"type":"pfpk","audience":"<your hostname>"}`            |
| Upload                     | Create a DAO draft and upload an image                                                                                                                                                                                                                 | Upload succeeds and the image loads through your gateway                                                                                                   |
| Upload login               | Only with `UPLOAD_AUTH=pfpk`: open an image upload with no wallet connected, click it, connect a wallet and upload an image                                                                                                                            | Shows "Log in to upload files." before a file is picked and opens the wallet login; with the wallet, at most one login signature, then the upload succeeds |
| Upload rate limit          | Only with `UPLOAD_RATE_LIMIT_MAX`: run `curl -X POST -H 'Content-Type: application/json' -d '{}' https://<domain>/api/uploadJson` one more time than the limit. With `UPLOAD_AUTH` on these requests store nothing; without it each stores a tiny file | The requests under the limit answer 401 (or 200 without `UPLOAD_AUTH`); the next answers 429 with a `Retry-After` header                                   |
| Propose, vote, execute     | On a test DAO, create a proposal, vote, and execute it after it passes                                                                                                                                                                                 | Each transaction succeeds and the page updates                                                                                                             |
| Optional services          | Check each service you kept or self-hosted (profile name, following a DAO, notifications)                                                                                                                                                              | Works; services you turned off do not appear                                                                                                               |
| Your own indexer           | Only with `NEXT_PUBLIC_CHAIN_INDEXERS`: run `curl -i <url>/up` for each entry, then open `https://<domain>/status`                                                                                                                                     | `curl` answers 200 with `"caughtUp":true`, and the chain is listed on the status page as caught up                                                         |

## 8. Operate it

- **Stay current.** DAO DAO develops on the `development` branch. Pull it,
  rebuild and redeploy regularly; on Vercel, connect the branch and every push
  redeploys. Read the commits for new environment variables: the template
  (`apps/dapp/.env.example`) and this guide change together with the code.
- **Publish your source.** The footer of every page links to the exact
  commit the site was built from. The code is licensed under AGPL-3.0: if you
  deploy changed code, push it to a public repository and set
  `NEXT_PUBLIC_SOURCE_REPOSITORY_URL` to it, so the link points at the code you
  actually run.
- **Security fixes.** Watch the repository's releases and security advisories,
  and redeploy promptly when a fix lands.
- **Upload abuse.** Unless you protect them, anyone who can reach your site
  can store files in your storage account through the upload routes. Turn on
  the wallet login and rate limits ([Protect your uploads](#protect-your-uploads)),
  add a platform or proxy rate limit for a hard cap, set a quota or spending
  limit with your storage provider, and watch usage. Set
  `UPLOAD_PROVIDER=none` to stop uploads immediately.
- **Node capacity.** Watch your RPC and REST nodes' error rates. Rate limiting
  shows up as slow or empty DAO pages.
- **Help.** Ask in the DAO DAO Discord (https://discord.daodao.zone) or open an
  issue at https://github.com/DA0-DA0/dao-dao-ui/issues.

## 9. Reference

### Variable reference

Side: **build** values are inlined into the app at build time and need a
rebuild; **server** values are read by the server at run time.

| Variable                                                                                           | Required                | Default when unset                                             | When unset or `none`                                                                                                                                                     | Side   |
| -------------------------------------------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------ |
| `NEXT_PUBLIC_MAINNET`                                                                              | Yes                     | testnet                                                        | `true` selects mainnet chains; anything else is testnet                                                                                                                  | build  |
| `NEXT_PUBLIC_SITE_URL`                                                                             | Yes                     | none                                                           | Links, metadata and wallet metadata use a wrong URL                                                                                                                      | build  |
| `NEXT_PUBLIC_LEGACY_URL_PREFIX`                                                                    | Yes                     | none                                                           | Redirects to legacy pages break                                                                                                                                          | build  |
| `NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`                                                                  | No                      | every supported chain                                          | Serves every chain of the network                                                                                                                                        | build  |
| `NEXT_PUBLIC_UNSUPPORTED_CHAIN_FALLBACK_URL`                                                       | No                      | `https://daodao.zone` or `https://testnet.daodao.zone`         | `none` hides the link on the not-supported page                                                                                                                          | build  |
| `NEXT_PUBLIC_CHAIN_ENDPOINTS`                                                                      | Recommended             | built-in endpoints                                             | Built-in public endpoints. `rpc` and `rest` replace the built-in ones, `rpcFallbacks` the free RPC fallbacks, `restFallbacks` adds Secret Network REST fallbacks         | build  |
| `NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS`                                                             | No                      | cosmos.directory and the chain registry are used               | `none` uses only the endpoints built into the app and those in `NEXT_PUBLIC_CHAIN_ENDPOINTS`, for RPC and REST ([use only your own nodes](#use-only-your-own-nodes))     | build  |
| `NEXT_PUBLIC_INDEXER_URL`                                                                          | No                      | `https://indexer.daodao.zone`                                  | `none` turns DAO DAO's indexer off for every chain without its own entry in `NEXT_PUBLIC_CHAIN_INDEXERS`, and the websocket off unless you run your own for those chains | build  |
| `NEXT_PUBLIC_INDEXER_DISABLED_CHAIN_IDS`                                                           | No                      | empty                                                          | Listed chains are read from the chain directly                                                                                                                           | build  |
| `NEXT_PUBLIC_CHAIN_INDEXERS`                                                                       | No                      | empty                                                          | Only DAO DAO's indexer is used. Each entry turns on your own indexer for a chain ([3.4](#34-your-own-indexer-for-a-chain-optional))                                      | build  |
| `NEXT_PUBLIC_WEB_SOCKET_PUSHER_HOST`                                                               | No                      | `ws.indexer.zone`                                              | `none` turns live updates off. Your own host is only relied on for chains read from your own indexer ([3.4](#34-your-own-indexer-for-a-chain-optional))                  | build  |
| `NEXT_PUBLIC_WEB_SOCKET_PUSHER_APP_KEY`                                                            | No                      | `daodao`                                                       |                                                                                                                                                                          | build  |
| `NEXT_PUBLIC_WEB_SOCKET_PUSHER_PORT`                                                               | No                      | `443`                                                          |                                                                                                                                                                          | build  |
| `NEXT_PUBLIC_IPFS_GATEWAY_TEMPLATE`                                                                | Recommended             | `https://ipfs.daodao.zone/ipfs/PATH`                           | Cannot be turned off                                                                                                                                                     | build  |
| `NEXT_PUBLIC_IMAGE_PROXY_TEMPLATE`                                                                 | No                      | `https://img-proxy.daodao.zone/?url=URL`                       | `none` loads images directly                                                                                                                                             | build  |
| `NEXT_PUBLIC_UPLOAD_MAX_FILE_SIZE_MB`                                                              | No                      | `3`                                                            | Used by the upload routes and the browser's image compression                                                                                                            | build  |
| `UPLOAD_PROVIDER`                                                                                  | Yes for uploads         | `filebase` if the three `FILEBASE_*` values are set            | Uploads off with a clear message                                                                                                                                         | server |
| `FILEBASE_ACCESS_KEY_ID`, `FILEBASE_SECRET_ACCESS_KEY`, `FILEBASE_BUCKET`                          | For `filebase`          | none                                                           |                                                                                                                                                                          | server |
| `UPLOAD_S3_ENDPOINT`, `UPLOAD_S3_BUCKET`, `UPLOAD_S3_ACCESS_KEY_ID`, `UPLOAD_S3_SECRET_ACCESS_KEY` | For `s3`                | none                                                           |                                                                                                                                                                          | server |
| `UPLOAD_S3_REGION`                                                                                 | No                      | `us-east-1`                                                    |                                                                                                                                                                          | server |
| `UPLOAD_S3_CID_METADATA_KEY`                                                                       | No                      | `cid`                                                          |                                                                                                                                                                          | server |
| `UPLOAD_PINATA_JWT`                                                                                | For `pinata`            | none                                                           |                                                                                                                                                                          | server |
| `UPLOAD_KUBO_API_URL`                                                                              | For `kubo`              | none                                                           |                                                                                                                                                                          | server |
| `UPLOAD_KUBO_AUTHORIZATION`                                                                        | No                      | none                                                           | No `Authorization` header is sent                                                                                                                                        | server |
| `UPLOAD_AUTH`                                                                                      | No                      | off                                                            | `pfpk` requires a wallet login for every upload; needs the profile service and `NEXT_PUBLIC_SITE_URL`                                                                    | server |
| `UPLOAD_RATE_LIMIT_MAX`                                                                            | No                      | off                                                            | Most uploads per window from one IP address, and from one profile with `UPLOAD_AUTH`                                                                                     | server |
| `UPLOAD_RATE_LIMIT_GLOBAL_MAX`                                                                     | No                      | off                                                            | Most uploads per window from everyone together, per server process                                                                                                       | server |
| `UPLOAD_RATE_LIMIT_WINDOW_SECONDS`                                                                 | No                      | `600`                                                          | Window for both limits, 1 to 86400                                                                                                                                       | server |
| `UPLOAD_RATE_LIMIT_IP_HEADER`                                                                      | No                      | `x-forwarded-for` on Vercel, otherwise none                    | `none` counts by the connection's address                                                                                                                                | server |
| `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`                                                             | Yes, except daodao.zone | DAO DAO's project                                              | Mobile wallets fail to connect on other domains                                                                                                                          | build  |
| `NEXT_PUBLIC_WEB3AUTH_CLIENT_ID`                                                                   | No                      | none                                                           | Email and social logins hidden                                                                                                                                           | build  |
| `NEXT_PUBLIC_WEB3AUTH_NETWORK`                                                                     | With a client ID        | `cyan` on mainnet, `testnet` otherwise                         |                                                                                                                                                                          | build  |
| `NEXT_PUBLIC_ALLOWED_IFRAME_PARENT_ORIGINS`                                                        | No                      | daodao.zone, dao.daodao.zone, app.osmosis.zone, localhost:3000 | Replaces the list; `NEXT_PUBLIC_SITE_URL` is always allowed                                                                                                              | build  |
| `NEXT_PUBLIC_SOURCE_REPOSITORY_URL`                                                                | Yes, for modified code  | `https://github.com/DA0-DA0/dao-dao-ui`                        | The footer links to `<repository>/tree/<commit>`, or to the repository when the commit is unknown. Also written to `/version.json`. Cannot be turned off                 | build  |
| `NEXT_PUBLIC_STARGAZE_GQL_INDEXER_URI`                                                             | Yes                     | none                                                           | Stargaze NFTs do not load                                                                                                                                                | build  |
| `NEXT_PUBLIC_STARGAZE_URL_BASE`                                                                    | Yes                     | none                                                           | Stargaze links break                                                                                                                                                     | build  |
| `NEXT_PUBLIC_STARGAZE_NAMES_CONTRACT`                                                              | Yes                     | none                                                           | Stargaze names do not resolve                                                                                                                                            | build  |
| `NEXT_PUBLIC_PFPK_API_BASE`                                                                        | No                      | none                                                           | Profiles off, and with them the services below that need profile tokens                                                                                                  | build  |
| `NEXT_PUBLIC_KVPK_API_BASE`                                                                        | No                      | none                                                           | Following, saved transactions and hidden balances off                                                                                                                    | build  |
| `NEXT_PUBLIC_INBOX_API_BASE`                                                                       | No                      | none                                                           | Notifications off                                                                                                                                                        | build  |
| `NEXT_PUBLIC_WEB_PUSH_PUBLIC_KEY`                                                                  | No                      | none                                                           | Push notifications off                                                                                                                                                   | build  |
| `NEXT_PUBLIC_DISCORD_NOTIFIER_API_BASE`                                                            | No                      | none                                                           | Discord notifier off                                                                                                                                                     | build  |
| `NEXT_PUBLIC_SEARCH_HOST`, `NEXT_PUBLIC_SEARCH_API_KEY`                                            | No                      | none                                                           | Search off                                                                                                                                                               | build  |
| `NEXT_PUBLIC_RETROACTIVE_COMPENSATION_API_BASE`                                                    | No                      | none                                                           | Retroactive compensation module hidden                                                                                                                                   | build  |
| `NEXT_PUBLIC_KADO_API_KEY`                                                                         | No                      | none                                                           | Fiat on-ramp hidden                                                                                                                                                      | build  |
| `NEXT_PUBLIC_FAST_AVERAGE_COLOR_API_TEMPLATE`                                                      | No                      | none                                                           | No accent colors from DAO images                                                                                                                                         | build  |
| `NEXT_PUBLIC_PLAUSIBLE_DOMAIN`                                                                     | No                      | Off, except on DAO DAO's own sites                             | DAO DAO's sites report as `daodao.zone` (SDA: `dao.daodao.zone`); others send nothing. Set your own domain to turn it on; `none` turns it off                            | build  |
| `NEXT_PUBLIC_PLAUSIBLE_SCRIPT_SRC`                                                                 | No                      | `https://vis.daodao.zone/dao/dao.js`                           | Point at your Plausible host when you set your own domain                                                                                                                | build  |
| `NEXT_PUBLIC_PLAUSIBLE_API`                                                                        | No                      | `https://vis.daodao.zone/dao/event`                            | Point at your Plausible host when you set your own domain                                                                                                                | build  |
| `NEXT_PUBLIC_SDA_DEFAULT_DAO_ADDRESS`                                                              | SDA only                | none                                                           | The SDA's root URL does not redirect to a DAO                                                                                                                            | build  |
| `NEXT_PUBLIC_DAPP_URL`                                                                             | No, SDA only            | `https://daodao.zone` or `https://testnet.daodao.zone`         |                                                                                                                                                                          | build  |

Build environment variables, set in the shell or the hosting platform. The
commit variables may also go in `.env.local`, which the version script reads
the same way Next.js does:

| Variable                                                                                            | Effect                                                                                                                                                                                                                |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VERCEL_GIT_COMMIT_SHA`, `GIT_COMMIT_SHA`, `GITHUB_SHA`, `CF_PAGES_COMMIT_SHA`, `RENDER_GIT_COMMIT` | The first one set becomes `commit` in `/version.json` and in the footer's source link. Without any of them, `git rev-parse HEAD` is used, and without git the commit is `null` and the footer links to the repository |
| `NODE_OPTIONS`                                                                                      | For example `--max-old-space-size=8192` for the build                                                                                                                                                                 |
| `SENTRY_AUTH_TOKEN`                                                                                 | With `CI=true`, uploads source maps to the Sentry project in `apps/*/sentry.properties` (DAO DAO's). Leave unset                                                                                                      |

### Supported chains

Chain IDs for `NEXT_PUBLIC_SUPPORTED_CHAIN_IDS`, as of this guide. The source of
truth is `BASE_SUPPORTED_CHAINS` in `packages/utils/constants/chains.ts`. The
chain name is the home page path (`/<name>`). The indexer column is the
built-in mode; `none` means users' browsers query the chain directly unless you
run your own indexer for it ([3.4](#34-your-own-indexer-for-a-chain-optional)).

| Chain                       | Chain ID               | Name             | Network | Indexer |
| --------------------------- | ---------------------- | ---------------- | ------- | ------- |
| Cosmos Hub                  | `cosmoshub-4`          | `cosmos`         | mainnet | none    |
| Juno                        | `juno-1`               | `juno`           | mainnet | none    |
| Osmosis                     | `osmosis-1`            | `osmosis`        | mainnet | none    |
| Neutron                     | `neutron-1`            | `neutron`        | mainnet | none    |
| Migaloo                     | `migaloo-1`            | `migaloo`        | mainnet | none    |
| Terra                       | `phoenix-1`            | `terra`          | mainnet | tx      |
| Terra Classic               | `columbus-5`           | `terraclassic`   | mainnet | tx      |
| Oraichain                   | `Oraichain`            | `oraichain`      | mainnet | none    |
| THORChain                   | `thorchain-1`          | `thorchain`      | mainnet | none    |
| Kopi                        | `luwak-1`              | `kopi`           | mainnet | none    |
| Regen                       | `regen-1`              | `regen`          | mainnet | tx      |
| Juno Testnet                | `uni-7`                | `juno`           | testnet | none    |
| Osmosis Testnet             | `osmo-test-5`          | `osmosis`        | testnet | none    |
| Neutron Testnet             | `pion-1`               | `neutron`        | testnet | none    |
| Migaloo Testnet             | `narwhal-2`            | `migaloo`        | testnet | none    |
| Secret Network Testnet      | `pulsar-3`             | `secret`         | testnet | none    |
| Babylon Testnet             | `bbn-test-5`           | `babylon`        | testnet | none    |
| THORChain Stagenet          | `thorchain-stagenet-2` | `thorchain`      | testnet | none    |
| Cosmos ICS Provider Testnet | `provider`             | `cosmosprovider` | testnet | none    |
| DAODISEO Testnet            | `ithaca-1`             | `daodiseo`       | testnet | none    |
| Regen Testnet               | `regen-upgrade`        | `regen`          | testnet | tx      |

The allowlist may also include chains that only appear in chain governance
(any chain from the chain registry with an RPC), but it must include at least
one chain from this table for the chosen network.

Pages for DAOs on chains outside the allowlist show "Chain not supported".
DAOs you serve keep working with their cross-chain accounts on other chains.

### External services the app calls

| Service                                                                                      | Run by           | Used for                                                                                                                    | Configurable                                                                                                   |
| -------------------------------------------------------------------------------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Indexer and websocket (`indexer.daodao.zone`, `ws.indexer.zone`)                             | DAO DAO          | Indexed chains, home stats, live updates                                                                                    | Yes                                                                                                            |
| IPFS gateway (`ipfs.daodao.zone`)                                                            | DAO DAO          | IPFS content                                                                                                                | Yes                                                                                                            |
| Image proxy (`img-proxy.daodao.zone`)                                                        | DAO DAO          | Non-IPFS images                                                                                                             | Yes                                                                                                            |
| Profiles, key-value storage, inbox, Discord notifier, retroactive compensation               | DAO DAO          | Optional features. The server also calls the profile service's `/auth` route to check upload logins when `UPLOAD_AUTH=pfpk` | Yes                                                                                                            |
| Search (`search.indexer.zone`)                                                               | DAO DAO          | Search                                                                                                                      | Yes                                                                                                            |
| Analytics (`vis.daodao.zone`)                                                                | DAO DAO          | Analytics                                                                                                                   | Yes                                                                                                            |
| RPC and REST nodes (Polkachu, publicnode and others), `cosmos.directory`, the chain registry | Public providers | Chain data                                                                                                                  | Yes (RPC and REST fallbacks; `NEXT_PUBLIC_CHAIN_REGISTRY_ENDPOINTS=none` drops cosmos.directory, the registry) |
| Skip API (`api.skip.build`)                                                                  | Skip             | Token prices and routes                                                                                                     | No                                                                                                             |
| Osmosis, Astroport and White Whale price APIs                                                | Those projects   | Token prices                                                                                                                | No                                                                                                             |
| Stargaze GraphQL API                                                                         | Stargaze         | NFTs and names                                                                                                              | Yes                                                                                                            |
| WalletConnect relay (`relay.walletconnect.org`)                                              | Reown            | Mobile wallets                                                                                                              | Project ID only                                                                                                |
| Web3Auth                                                                                     | Web3Auth         | Social login                                                                                                                | Yes                                                                                                            |
| Average color (`fac.withoutdoing.com`)                                                       | third party      | DAO accent colors                                                                                                           | Yes                                                                                                            |

### SDA differences

The single DAO app (`apps/sda`) is deployed the same way with these changes:

- Use `apps/sda/.env.example`, `apps/sda/.env.local`, `pnpm sda build` and
  `pnpm sda start`, and root directory `apps/sda` on Vercel.
- Set `NEXT_PUBLIC_SDA_DEFAULT_DAO_ADDRESS` to the DAO it shows.
- `NEXT_PUBLIC_DAPP_URL` sets where its "open in DAO DAO" link points.
- On DAO DAO's own deployments the default Plausible domain is
  `dao.daodao.zone`.
