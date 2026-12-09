import { Download, DownloadDone } from '@mui/icons-material'
import clsx from 'clsx'
import {
  CSSProperties,
  ComponentType,
  ReactNode,
  useRef,
  useState,
} from 'react'
import toast from 'react-hot-toast'
import { useTranslation } from 'react-i18next'

import { TransProps } from '@dao-dao/types'

import { Loader } from '../logo/Loader'

export type FileDropInputProps = {
  onSelect: (file: File, fileUrl: string) => void | Promise<void>
  Icon?: ComponentType<{ className: string }>
  IconHover?: ComponentType<{ className: string }>
  dropHereText?: string
  dragHereOrSelect?: ReactNode
  Trans?: ComponentType<TransProps>
  className?: string
  style?: CSSProperties
  loading?: boolean
  hideText?: boolean
  allowedMimetypes?: string[]
  /**
   * If true, no file can be selected or dropped, and `disabledText` is shown.
   */
  disabled?: boolean
  disabledText?: string
  /**
   * If set while `disabled`, clicking the input calls this instead of doing
   * nothing, for example to log in.
   */
  onDisabledClick?: () => void
}

export const FileDropInput = ({
  onSelect,
  Icon = Download,
  IconHover = DownloadDone,
  dropHereText,
  dragHereOrSelect,
  Trans,
  className,
  style,
  loading,
  hideText,
  allowedMimetypes,
  disabled,
  disabledText,
  onDisabledClick,
}: FileDropInputProps) => {
  const { t } = useTranslation()

  const [dragHovering, setDragHovering] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  return (
    <div
      aria-disabled={disabled}
      className={clsx(
        'flex flex-col items-center justify-center gap-2 overflow-hidden rounded-md bg-cover bg-center p-6 outline outline-border-primary',
        disabled && !onDisabledClick ? 'cursor-not-allowed' : 'cursor-pointer',
        dragHovering ? 'outline-solid' : 'outline-dashed',
        className
      )}
      onClick={() =>
        disabled ? onDisabledClick?.() : inputRef.current?.click()
      }
      onDragEnter={(e) => {
        e.preventDefault()
        e.stopPropagation()
        if (!disabled) {
          setDragHovering(true)
        }
      }}
      onDragLeave={(e) => {
        e.preventDefault()
        e.stopPropagation()
        setDragHovering(false)
      }}
      onDragOver={
        // Prevent default behavior which is stopping drop event from firing. We
        // want to allow dropping.
        (e) => {
          e.preventDefault()
          e.stopPropagation()
        }
      }
      onDrop={(e) => {
        // Prevent default behavior which is to open the file in the browser.
        e.preventDefault()
        e.stopPropagation()

        setDragHovering(false)

        if (disabled) {
          return
        }

        // Select file if exists.
        const file = e.dataTransfer.files?.[0]
        if (file) {
          if (
            allowedMimetypes?.length &&
            !allowedMimetypes.includes(file.type)
          ) {
            toast.error(
              t('error.invalidFileTypeAllowed', {
                types: allowedMimetypes.join(', '),
              })
            )
            return
          }

          onSelect(file, URL.createObjectURL(file))
        }
      }}
      style={style}
    >
      <input
        accept={allowedMimetypes?.join(',')}
        className="hidden"
        disabled={disabled}
        onChange={(e) => {
          // Select file if exists, and then unselect so another file can be
          // selected.
          const file = e.target.files?.[0]
          if (file) {
            // Unselect file.
            e.target.value = ''

            if (
              allowedMimetypes?.length &&
              !allowedMimetypes.includes(file.type)
            ) {
              toast.error(
                t('error.invalidFileTypeAllowed', {
                  types: allowedMimetypes.join(', '),
                })
              )
              return
            }

            onSelect(file, URL.createObjectURL(file))
          }
        }}
        onClick={(e) => {
          // Don't click on parent which also opens file dialog.
          e.stopPropagation()
        }}
        ref={inputRef}
        type="file"
      />

      {disabled ? (
        <div className="pointer-events-none flex flex-col items-center gap-2 rounded-lg p-2">
          <Icon className="!h-10 !w-10 text-icon-interactive-disabled" />
          <p
            className={clsx(
              'secondary-text text-center',
              onDisabledClick && 'underline'
            )}
          >
            {disabledText}
          </p>
        </div>
      ) : loading ? (
        <div className="pointer-events-none flex flex-col items-center rounded-lg bg-background-overlay p-4">
          <Loader size={24} />
        </div>
      ) : (
        !hideText && (
          <div className="pointer-events-none flex flex-col items-center gap-2 rounded-lg p-2 transition">
            {dragHovering ? (
              <IconHover className="!h-10 !w-10" />
            ) : (
              <Icon className="!h-10 !w-10" />
            )}

            <p className="secondary-text text-center">
              {dragHovering
                ? dropHereText || t('form.dropFileHere')
                : dragHereOrSelect ||
                  (Trans && (
                    <Trans i18nKey="form.dragFileHereOrClick">
                      Drag file here or{' '}
                      <span className="pointer-events-auto underline transition-opacity hover:opacity-80 active:opacity-70">
                        click
                      </span>{' '}
                      to select one.
                    </Trans>
                  ))}
            </p>
          </div>
        )
      )}
    </div>
  )
}
