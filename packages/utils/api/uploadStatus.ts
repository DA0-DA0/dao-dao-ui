import { NextApiRequest, NextApiResponse } from 'next'

import { getUploadStatus } from '../server'

/**
 * Whether file uploads are configured on this deployment. The browser uses this
 * to show a disabled state instead of failing uploads.
 */
export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    res.status(405).json({ error: 'Method not allowed.' })
    return
  }

  res.status(200).json(getUploadStatus())
}
