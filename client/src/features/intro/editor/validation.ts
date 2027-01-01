import { t } from './editorLocale'
function valid(value: string, rule?: string) {
  switch (rule) {
    case 'prefix':
      return !/^5(?:\s|[.)–:-]|$)/.test(value)
    case 'time':
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) || (!value.includes(':') && /\p{L}/u.test(value))
    case 'feast': {
      const match = /^(\d{1,2})\/(\d{1,2})$/.exec(value)
      if (!match) return false
      const day = Number(match[1]),
        month = Number(match[2])
      return month >= 1 && month <= 12 && day >= 1 && day <= new Date(2000, month, 0).getDate()
    }
    case 'url': {
      try {
        const url = new URL(value)
        return /^https:\/\//i.test(value) && !url.username && !url.password && !!url.hostname && !/[\p{Cc}\\]/u.test(value)
      } catch {
        return false
      }
    }
    default:
      return true
  }
}
export function firstError(panel: Element) {
  for (const field of panel.querySelectorAll<HTMLElement>('[data-error],input,textarea')) {
    let error = field.dataset.error
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      const value = field.value.trim()
      if ((field.required && !value) || (field.maxLength > 0 && value.length > field.maxLength) || (value && !valid(value, field.dataset.rule)))
        error = t('invalid')
    }
    if (error) {
      field.setAttribute('aria-invalid', 'true')
      return { field, error }
    }
  }
}
