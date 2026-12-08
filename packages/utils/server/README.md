# @dao-dao/utils/server

This folder is for utils that only work in Node.js. These are likely used by the
Next.js server API routes.

Upload storage lives in `upload/`: a small provider interface with Filebase (the
default), a generic S3-compatible service, Pinata and a self-hosted IPFS Kubo
node. `resolveUploadProvider` picks one from the server environment when a
request is handled. `authorizeUpload` (`upload/protection.ts`) adds the
optional wallet login (`upload/auth.ts`, checked with the profile service) and
in-memory rate limits (`upload/rateLimit.ts`). See `DEPLOYMENT.md` at the
repository root for the variables.
