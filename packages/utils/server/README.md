# @dao-dao/utils/server

This folder is for utils that only work in Node.js. These are likely used by the
Next.js server API routes.

Upload storage lives in `upload/`: a small provider interface with Filebase (the
default), a generic S3-compatible service, Pinata and a self-hosted IPFS Kubo
node. `resolveUploadProvider` picks one from the server environment when a
request is handled. See `DEPLOYMENT.md` at the repository root for the
variables.
