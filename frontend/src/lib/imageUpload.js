// Checks on the chosen image BEFORE uploading it (the backend checks again, with the same rules).

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024 // the backend's limit (main.py MAX_UPLOAD_BYTES)
const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png']

/** A clear message if the file cannot be analysed, or null if it looks fine. */
export function checkImageFile(file) {
  const name = (file?.name || '').toLowerCase()
  if (!ALLOWED_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return `“${file?.name || 'This file'}” is not a JPG, JPEG or PNG image. Only these formats can be analysed.`
  }
  if (file.size === 0) return 'This file is empty.'
  if (file.size > MAX_UPLOAD_BYTES) {
    return `This image is ${(file.size / 1024 / 1024).toFixed(1)} MB. The limit is 8 MB: please choose a smaller file.`
  }
  return null
}
