import { nanoid } from 'nanoid'
import { NextApiRequest, NextApiResponse } from 'next'

import {
  authorizeUpload,
  parseForm,
  sendUploadError,
  uploadToIpfs,
} from '../server'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    // Check storage, rate limits and login before parsing so a refused
    // request's upload is not buffered first.
    const { provider } = await authorizeUpload(req)

    // Parse file from form.
    const { fileData, fileExtension, mimetype } = await parseForm(req, {
      requireFile: true,
    })
    // Type-check. Parser should throw error if no file is found.
    if (!fileData || !fileExtension) {
      throw new Error('No file found.')
    }

    const cid = await uploadToIpfs(
      fileData,
      `${nanoid()}.${fileExtension}`,
      mimetype,
      provider
    )

    res.status(200).json({
      cid,
    })
  } catch (err) {
    sendUploadError(res, err)
  }
}

// Disable default body parser since Formidable parses for us.
export const config = {
  api: {
    bodyParser: false,
  },
}
