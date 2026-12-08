# @dao-dao/utils/api

This folder contains the Next.js API functions used by the apps.

The upload routes (`uploadFile`, `uploadImage`, `uploadJson`, `uploadNft`)
store files through the provider configured in `../server/upload` and answer
503 with code `uploads_disabled` when no storage is configured.
`uploadStatus` tells the browser whether uploads are configured so inputs can
show a disabled state.
