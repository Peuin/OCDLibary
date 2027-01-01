import type { TranslationFileFormat } from '../api/translation-files.types'

/** Peuin's ceiling (decision 2); the server may announce a lower one through `maxBytes`. */
export const MAX_TRANSLATION_FILE_BYTES = 100 * 1024 * 1024

function extensionOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

async function headBytes(file: Blob, length: number): Promise<Uint8Array> {
  const slice = file.slice(0, length)
  const buffer = typeof slice.arrayBuffer === 'function' ? await slice.arrayBuffer() : await new Response(slice).arrayBuffer()
  return new Uint8Array(buffer)
}

/**
 * A quick local check so an obviously wrong file fails before it is uploaded. The server still
 * parses the document; this only compares the extension with the signature.
 */
export async function detectTranslationFormat(file: File): Promise<TranslationFileFormat | null> {
  const extension = extensionOf(file.name)
  if (extension !== 'pdf' && extension !== 'epub') return null
  const bytes = await headBytes(file, 5)
  const isPdf = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04
  if (extension === 'pdf' && isPdf) return 'pdf'
  if (extension === 'epub' && isZip) return 'epub'
  return null
}
