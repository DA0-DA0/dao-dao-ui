# @dao-dao/dapp

Web application for creating and managing multiple DAOs. Live in production at
[daodao.zone](https://daodao.zone).

To deploy your own instance, see [DEPLOYMENT.md](../../DEPLOYMENT.md).

## Development

```bash
pnpm dev
# or
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the
result.

You can start editing the page by modifying `pages/index.tsx`. The page
auto-updates as you edit the file.

## Environments

Copy one of the committed environment files to `.env.local` before running
`pnpm dev`. `.env.example` lists every available variable with comments, and
[DEPLOYMENT.md](../../DEPLOYMENT.md) explains each one.

### Testnet

Note: you can get Juno Testnet tokens ($JUNOX) from the #faucet channel in the
main [Juno Discord](https://discord.com/invite/QcWPfK4gJ2).

```bash
cp .env.testnet .env.local
pnpm dev # starts nextjs dev server
```

### Mainnet

NOTE: this will be using real networks and real tokens. Use with caution. We
highly recommend using the [testnet config](#testnet) for local development.

```bash
cp .env.mainnet .env.local
```

## Requirements

Please ensure you have the [Keplr wallet
extension](https://chrome.google.com/webstore/detail/keplr/dmkamcknogkgcdfhhbddcghachkejeap)
installed in your Chrome-based browser (Chrome, Brave, etc).

## Main Libraries

We use a handful of powerful libraries to build this dApp.

To learn more about Next.js, CosmJS, Keplr, and Tailwind CSS, take a look at the
following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js
  features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.
- [CosmJS Repository](https://github.com/cosmos/cosmjs) -JavaScript library for
  Cosmos ecosystem.
- [@cosmjs/cosmwasm-stargate
  Documentation](https://cosmos.github.io/cosmjs/latest/cosmwasm-stargate/modules.html)
  - CosmJS CosmWasm Stargate module documentation.
- [Keplr Wallet Documentation](https://docs.keplr.app/api/cosmjs.html) - using
  Keplr wallet with CosmJS.
- [Tailwind CSS Documentation](https://tailwindcss.com/docs) - utility-first CSS
  framework.

## Contributing

Interested in contributing to DAO DAO? Check out
[CONTRIBUTING.md](../../CONTRIBUTING.md).

## Disclaimer

DAO DAO TOOLING IS PROVIDED “AS IS”, AT YOUR OWN RISK, AND WITHOUT WARRANTIES OF
ANY KIND. No developer or entity involved in creating the DAO DAO UI or smart
contracts will be liable for any claims or damages whatsoever associated with
your use, inability to use, or your interaction with other users of DAO DAO
tooling, including any direct, indirect, incidental, special, exemplary,
punitive or consequential damages, or loss of profits, cryptocurrencies, tokens,
or anything else of value.
