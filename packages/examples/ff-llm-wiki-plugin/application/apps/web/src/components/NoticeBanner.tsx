import { CheckCircleIcon, AlertCircleIcon, CloseIcon } from './Icons'
import type { Notice } from '../hooks/useNotice'

interface NoticeBannerProps {
  notice: Notice | null
  onClose?: () => void
  variant?: 'inline' | 'fixed'
}

export function NoticeBanner({ notice, onClose, variant = 'inline' }: NoticeBannerProps) {
  if (!notice) return null

  const positionClass =
    variant === 'fixed'
      ? 'fixed right-5 top-20 z-50 max-w-md shadow-2xl backdrop-blur-xl'
      : ''

  return (
    <div
      className={`${positionClass} flex items-center gap-2.5 rounded-xl border px-4 py-3 text-[15px] ${
        notice.kind === 'success'
          ? 'border-emerald-400/20 bg-emerald-500/10 text-emerald-200'
          : 'border-rose-400/20 bg-rose-500/10 text-rose-200'
      }`}
    >
      {notice.kind === 'success' ? (
        <CheckCircleIcon className="h-4 w-4 shrink-0" />
      ) : (
        <AlertCircleIcon className="h-4 w-4 shrink-0" />
      )}
      <span>{notice.text}</span>
      {onClose && (
        <button
          onClick={onClose}
          className="ml-auto rounded p-0.5 text-current/70 hover:bg-white/10 hover:text-current"
          aria-label="关闭提示"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      )}
    </div>
  )
}
