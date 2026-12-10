import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'

const TRANSPARENT_PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

export function formatExportError(error) {
  if (!error) return 'erro desconhecido'
  if (typeof error === 'string') return error
  if (error instanceof Error && error.message) return error.message
  if (typeof Event !== 'undefined' && error instanceof Event) {
    const target = error.target
    const src = target && 'src' in target ? String(target.src || '').slice(0, 80) : ''
    return src ? `falha ao carregar imagem (${src})` : `falha de renderização (${error.type || 'event'})`
  }
  try {
    return JSON.stringify(error)
  } catch {
    return 'erro desconhecido'
  }
}

function withPatchedCss(run) {
  const original = CSSStyleDeclaration.prototype.getPropertyValue
  CSSStyleDeclaration.prototype.getPropertyValue = function patched(prop) {
    return original.call(this, prop) ?? ''
  }
  return Promise.resolve()
    .then(run)
    .finally(() => {
      CSSStyleDeclaration.prototype.getPropertyValue = original
    })
}

export async function captureElementPng(element, {
  backgroundColor = '#ffffff',
  width,
  height,
  pixelRatio = 1.5,
  style,
  filter
} = {}) {
  if (!element) throw new Error('Elemento para exportação não encontrado.')
  const safeWidth = Math.min(Math.ceil(width || element.scrollWidth || element.offsetWidth || 1000), 3600)
  const safeHeight = Math.min(Math.ceil(height || element.scrollHeight || element.offsetHeight || 800), 3600)

  return withPatchedCss(async () => {
    const dataUrl = await toPng(element, {
      cacheBust: true,
      pixelRatio,
      backgroundColor,
      width: safeWidth,
      height: safeHeight,
      skipFonts: true,
      imagePlaceholder: TRANSPARENT_PIXEL,
      filter,
      style: {
        width: `${safeWidth}px`,
        height: `${safeHeight}px`,
        overflow: 'visible',
        transform: 'none',
        ...style
      }
    })
    if (!dataUrl || dataUrl === 'data:,') throw new Error('A exportação retornou uma imagem vazia.')
    return dataUrl
  })
}

export function downloadDataUrl(filename, dataUrl) {
  const link = document.createElement('a')
  link.download = filename
  link.href = dataUrl
  link.click()
}

export async function downloadPdfFromPng(filename, dataUrl) {
  const image = new Image()
  image.src = dataUrl
  await new Promise((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('Falha ao montar a imagem do organograma.'))
  })

  const margin = 24
  const pxToPt = 0.75
  const maxSide = 4800
  let contentWidth = image.width * pxToPt
  let contentHeight = image.height * pxToPt
  const scale = Math.min(1, maxSide / contentWidth, maxSide / contentHeight)
  contentWidth *= scale
  contentHeight *= scale

  const pageWidth = contentWidth + margin * 2
  const pageHeight = contentHeight + margin * 2
  const pdf = new jsPDF({
    orientation: pageWidth >= pageHeight ? 'landscape' : 'portrait',
    unit: 'pt',
    format: [pageWidth, pageHeight],
    compress: true
  })
  pdf.addImage(dataUrl, 'PNG', margin, margin, contentWidth, contentHeight, undefined, 'FAST')
  pdf.save(filename)
}
