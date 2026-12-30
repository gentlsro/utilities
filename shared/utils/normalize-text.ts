// Everything but letters, digits and the marks that belong to them, of any script. (Latin's combining marks are
// removed before, so í is i.)
const NON_TEXT = /[^\p{L}\p{M}\p{N}\s]/gu

/** Text as searching and filtering compare it: lower case, without diacritics and punctuation */
export function normalizeText(
  txt: string,
  options?: {
    lowerCase?: boolean
    removeConsecutiveSpaces?: boolean
  },
) {
  let normalizedText = ''
  const { lowerCase = true } = options || {}

  if (typeof txt !== 'string') {
    return txt
  }

  if (lowerCase) {
    normalizedText = txt
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036F]/g, '')
      .replace(NON_TEXT, '')
  } else {
    normalizedText = txt
      .normalize('NFKD')
      .replace(/[\u0300-\u036F]/g, '')
      .replace(NON_TEXT, '')
  }

  if (options?.removeConsecutiveSpaces) {
    return normalizedText.replace(/\s+/g, ' ')
  }

  return normalizedText
}
