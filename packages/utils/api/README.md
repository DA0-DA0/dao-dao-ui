# @dao-dao/utils/api

This folder contains the Next.js API functions used by the apps.

The upload routes (`uploadFile`, `uploadImage`, `uploadJson`, `uploadNft`)
store files through the provider configured in `../server/upload` and answer
503 with code `uploads_disabled` when no storage is configured. Each starts with
`authorizeUpload`, which also applies the optional upload login
(`UPLOAD_AUTH`, 401 `upload_unauthorized` or 503 `upload_auth_unavailable`) and
rate limits (`UPLOAD_RATE_LIMIT_*`, 429 `upload_rate_limited` with
`Retry-After`) before the upload is read. With none of those set it does not
read the request.
`uploadStatus` tells the browser whether uploads are configured so inputs can
show a disabled state, and which login uploads need when `UPLOAD_AUTH` is on.
