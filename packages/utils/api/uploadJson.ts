import { nanoid } from 'nanoid'
import { NextApiRequest, NextApiResponse } from 'next'

import {
  getUploadErrorResponse,
  mustResolveUploadProvider,
  uploadToIpfs,
} from '../server'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    // Check storage first so a deployment without storage answers 503.
    const provider = mustResolveUploadProvider()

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
    const { status, body } = getUploadErrorResponse(err)
    res.status(status).json(body)
  }
}
