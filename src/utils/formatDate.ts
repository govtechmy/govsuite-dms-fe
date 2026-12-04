export interface FormattedDateParts {
  weekday: string
  day: string
  month: string
  year: string
}

const SHORT_MONTH_NAMES: Record<'en' | 'ms', readonly string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  ms: ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogos', 'Sep', 'Okt', 'Nov', 'Dis'],
}

const SHORT_WEEKDAY_NAMES: Record<'en' | 'ms', readonly string[]> = {
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  ms: ['Ahd', 'Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab'],
}

/**
 * Converts an ISO date string to date components (weekday, day, month, year).
 * @param dateString - ISO date string or any date parseable by Date constructor
 * @param lang - Language of the weekday and month names: 'en' or 'ms'. Defaults to 'en'.
 * @returns Named date parts, not a positional array, so callers can lay them out freely
 */
export const formatISODate = (dateString: string, lang: 'en' | 'ms' = 'en'): FormattedDateParts => {
  const date = dateString ? new Date(dateString) : new Date()

  return {
    weekday: SHORT_WEEKDAY_NAMES[lang][date.getDay()],
    day: String(date.getDate()).padStart(2, '0'),
    month: SHORT_MONTH_NAMES[lang][date.getMonth()],
    year: String(date.getFullYear()),
  }
}

/**
 * Converts an ISO date string to a readable date string (DD Mon YYYY).
 * Returns an empty string when the input cannot be parsed.
 * @param lang - Language of the month name: 'en' (e.g. Aug) or 'ms' (e.g. Ogos). Defaults to 'en'.
 */
export const formatISODateString = (dateString: string, lang: 'en' | 'ms' = 'en'): string => {
  const date = new Date(dateString)

  if (Number.isNaN(date.getTime())) {
    return ''
  }

  const day = String(date.getDate()).padStart(2, '0')
  const month = SHORT_MONTH_NAMES[lang][date.getMonth()]
  const year = date.getFullYear()

  return `${day} ${month} ${year}`
}

/**
 * Converts a dd-mm-yy or dd-mm-yyyy date string to ISO format.
 * Returns null when the input is invalid.
 */
export const convertDdMmYyToIso = (value: string): string | null => {
  const [dayString, monthString, yearString] = value.split('-')
  const day = Number(dayString)
  const month = Number(monthString)
  const parsedYear = Number(yearString)

  if (!day || !month || !parsedYear) {
    return null
  }

  const year = yearString.length === 2 ? 2000 + parsedYear : parsedYear
  const parsed = new Date(Date.UTC(year, month - 1, day))

  if (Number.isNaN(parsed.getTime())) {
    return null
  }

  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null
  }

  return parsed.toISOString()
}

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

/**
 * Parses a YYYY-MM-DD date string to a Date object.
 * Returns undefined if the input is invalid.
 */
export const parseDateValue = (value: string): Date | undefined => {
  if (!value || !ISO_DATE_PATTERN.test(value)) return undefined
  const [year, month, day] = value.split('-').map(Number)
  if (!year || !month || !day) return undefined
  const parsed = new Date(year, month - 1, day)
  if (Number.isNaN(parsed.getTime())) return undefined
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return undefined
  }
  return parsed
}

/**
 * Validates whether a string is a strict ISO date in YYYY-MM-DD format.
 */
export const isValidIsoDate = (value: string): boolean => {
  if (!ISO_DATE_PATTERN.test(value)) {
    return false
  }

  return parseDateValue(value) !== undefined
}

/**
 * Formats a Date object to YYYY-MM-DD format.
 */
export const formatDateValue = (date: Date): string => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Parses a DD-MM-YYYY date string to a Date object.
 * Returns undefined if the input is invalid.
 */
export const parseDocumentDateValue = (value: string): Date | undefined => {
  if (!value) return undefined
  const [day, month, year] = value.split('-').map(Number)
  if (!day || !month || !year) return undefined
  const parsed = new Date(year, month - 1, day)
  if (Number.isNaN(parsed.getTime())) return undefined
  if (
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return undefined
  }
  return parsed
}

/**
 * Formats a Date object to DD-MM-YYYY format.
 */
export const formatDocumentDateValue = (date: Date): string => {
  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  return `${day}-${month}-${year}`
}

/**
 * Formats an ISO date-time string for read-only display as "dd/mm/yyyy, HH:mm hrs"
 * (24-hour clock, local time). Returns '-' when the input is missing or invalid.
 */
export const formatDateTimeDisplay = (value?: string): string => {
  if (!value) return '-'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'

  const day = String(date.getDate()).padStart(2, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')

  return `${day}/${month}/${year}, ${hours}:${minutes}`
}

/**
 * Formats an ISO date-time string for read-only display as "dd/mm/yyyy, hh:mm AM/PM"
 * (12-hour clock, UTC time). Returns '-' when the input is missing or invalid.
 */
export const formatDateTimeUpdatedDisplay = (value?: string): string => {
  if (!value) return '-'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '-'

  // 'en-GB' enforces the DD/MM/YYYY format
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
    .format(date)
    .toUpperCase()
}
