import { nanoid } from 'nanoid'
import { NextApiRequest, NextApiResponse } from 'next'

import { authorizeUpload, sendUploadError, uploadToIpfs } from '../server'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    // Check storage, rate limits and login first.
    const { provider } = await authorizeUpload(req)

    if (typeof req.body !== 'object' || req.body === null) {
      throw new Error('Invalid request body.')
    }

    const cid = await uploadToIpfs(
      JSON.stringify(req.body, null, 2),
      `${nanoid()}.json`,
      'application/json',
      provider
    )

    res.status(200).json({
      cid,
    })
  } catch (err) {
    sendUploadError(res, err)
  }
}
