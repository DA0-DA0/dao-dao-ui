import { ComponentType, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { TransProps } from '@dao-dao/types'
import { UploadStatus } from '@dao-dao/utils'

import { UploadLoginContext } from '../../contexts/UploadLogin'
import { useUploadAvailability } from '../../hooks/useUploadsEnabled'
import { useUploadStatus } from '../../hooks/useUploadStatus'
import { FileUploadInput } from './FileUploadInput'
import { ImageUploadInput } from './ImageUploadInput'
import { UploadUnavailableNotice } from './UploadUnavailableNotice'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('browser-image-compression', () => ({ default: vi.fn() }))
vi.mock('../../hooks/useUploadStatus', () => ({
  useUploadStatus: vi.fn(),
}))

const SETTING_OFF: UploadStatus = { enabled: true }
const SETTING_ON: UploadStatus = {
  enabled: true,
  auth: { type: 'pfpk', audience: 'dao.example.com' },
}

const LABEL = 'upload'

const Trans: ComponentType<TransProps> = ({ children }) => (
  <>{children as ReactNode}</>
)

// The upload button in the NFT and Press actions: a notice plus a button that
// is disabled unless uploads are available.
const UploadButton = () => {
  const availability = useUploadAvailability()
  return (
    <>
      <UploadUnavailableNotice availability={availability} />
      <button disabled={availability.state !== 'available'}>{LABEL}</button>
    </>
  )
}

const renderAll = (status: UploadStatus, loggedIn: boolean) => {
  vi.mocked(useUploadStatus).mockReturnValue(status)
  const render = (node: ReactNode) =>
    renderToStaticMarkup(
      <UploadLoginContext.Provider value={{ loggedIn, logIn: () => {} }}>
        {node}
      </UploadLoginContext.Provider>
    )
  return {
    image: render(<ImageUploadInput Trans={Trans} onChange={() => {}} />),
    file: render(<FileUploadInput Trans={Trans} onChange={() => {}} />),
    button: render(<UploadButton />),
  }
}

beforeEach(() => {
  vi.mocked(useUploadStatus).mockReset()
})

describe('upload inputs and buttons', () => {
  test('setting off: unchanged whether or not a wallet is connected', () => {
    for (const loggedIn of [false, true]) {
      const { image, file, button } = renderAll(SETTING_OFF, loggedIn)
      for (const html of [image, file]) {
        expect(html).toContain('aria-disabled="false"')
        expect(html).toContain('cursor-pointer')
        expect(html).not.toContain('info.logInToUpload')
      }
      expect(button).not.toContain('info.logInToUpload')
      expect(button).toBe('<button>upload</button>')
    }
  })

  test('setting on and logged out: disabled log-in-to-upload state with a way to log in', () => {
    const { image, file, button } = renderAll(SETTING_ON, false)
    for (const html of [image, file]) {
      expect(html).toContain('aria-disabled="true"')
      expect(html).toContain('info.logInToUpload')
      expect(html).not.toContain('info.uploadsDisabled')
      // Clickable to log in, not the not-allowed cursor.
      expect(html).toContain('cursor-pointer')
      expect(html).not.toContain('cursor-not-allowed')
      expect(html).toMatch(/<input[^>]*disabled=""/)
    }
    expect(button).toContain('<button class="caption-text underline')
    expect(button).toContain('info.logInToUpload')
    expect(button).toContain('<button disabled="">upload</button>')
  })

  test('setting on and logged in: uploads are available', () => {
    const { image, file, button } = renderAll(SETTING_ON, true)
    for (const html of [image, file]) {
      expect(html).toContain('aria-disabled="false"')
      expect(html).not.toContain('info.logInToUpload')
    }
    expect(button).toBe('<button>upload</button>')
  })

  test('storage not configured still shows the uploads disabled state', () => {
    const { image, file, button } = renderAll({ enabled: false }, false)
    for (const html of [image, file]) {
      expect(html).toContain('aria-disabled="true"')
      expect(html).toContain('info.uploadsDisabled')
      expect(html).toContain('cursor-not-allowed')
      expect(html).not.toContain('info.logInToUpload')
    }
    expect(button).toContain('<p class="caption-text">info.uploadsDisabled</p>')
    expect(button).toContain('<button disabled="">upload</button>')
  })
})
