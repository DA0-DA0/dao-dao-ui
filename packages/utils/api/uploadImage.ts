import { nanoid } from 'nanoid'
import { NextApiRequest, NextApiResponse } from 'next'

import {
  getUploadErrorResponse,
  mustResolveUploadProvider,
  parseForm,
  uploadToIpfs,
} from '../server'

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  try {
    // Check storage before parsing so a deployment without storage does not
    // buffer the upload first.
    const provider = mustResolveUploadProvider()

    // Parse image from form.
    const {
      fileData: imageData,
      fileExtension: imageExtension,
      mimetype,
    } = await parseForm(req, {
      requireFile: true,
      allowedFiletype: 'image',
    })
    // Type-check. Parser should throw error if no image is found.
    if (!imageData || !imageExtension) {
      throw new Error('No image found.')
    }

    const cid = await uploadToIpfs(
      imageData,
      `${nanoid()}.${imageExtension}`,
      mimetype,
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

// Disable default body parser since Formidable parses for us.
export const config = {
  api: {
    bodyParser: false,
  },
}
