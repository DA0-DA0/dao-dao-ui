# DAO DAO single-DAO app (SDA, https://dao.daodao.zone) image. Build from the
# repository root:
#
#   docker build -f apps/sda/Dockerfile \
#     --build-arg GIT_COMMIT_SHA=$(git rev-parse HEAD) -t dao-dao-sda .
#   docker run -p 3000:3000 dao-dao-sda
#
# See "Docker" in DEPLOYMENT.md for the build arguments and runtime settings.

# Node.js 22, matching CI and the Vercel deployments.
FROM node:22-bookworm

# Env file with the build settings (NEXT_PUBLIC_* values are fixed at build
# time). The default matches dao.daodao.zone. Pass a path inside the build
# context to use your own.
ARG ENV_FILE=apps/sda/.env.mainnet
# Commit recorded in /version.json and the footer's source link. The build
# context has no .git folder, so pass it explicitly.
ARG GIT_COMMIT_SHA=
# Heap limit for the build. Public CI runners have 16 GB of memory; leave room
# outside V8.
ARG BUILD_NODE_OPTIONS=--max-old-space-size=8192

ENV NEXT_TELEMETRY_DISABLED=1 \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0

# Use the pnpm version pinned in package.json.
RUN corepack enable

WORKDIR /app

# Download dependencies using only the lockfile, so this layer is cached until
# the lockfile changes.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches ./patches
RUN pnpm fetch --frozen-lockfile

COPY . .
# CI=true lets pnpm replace the node_modules folder that `pnpm fetch` created
# without asking for confirmation on a terminal.
RUN CI=true pnpm install --offline --frozen-lockfile

# Next.js reads env files from the app folder, not the repository root.
# .env.production replaces any copy in the build context, and .dockerignore
# keeps .env and .env*.local out, so the build uses exactly this file.
COPY ${ENV_FILE} apps/sda/.env.production

RUN NODE_OPTIONS="$BUILD_NODE_OPTIONS" GIT_COMMIT_SHA="$GIT_COMMIT_SHA" \
    pnpm sda build

ENV NODE_ENV=production \
    PORT=3000
EXPOSE 3000
CMD ["pnpm", "sda", "start"]
