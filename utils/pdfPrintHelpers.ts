import type { jsPDF } from 'jspdf'

/**
 * Inserta una imagen base64 en jsPDF sin romper la generación del documento
 * si el logo viene en un formato no soportado (SVG, WebP corrupto, URL, etc.).
 */
export function safeAddLogoToPDF(
  doc: jsPDF,
  logoBase64: string | null | undefined,
  x: number,
  y: number,
  w: number,
  h: number
): boolean {
  if (!logoBase64 || typeof logoBase64 !== 'string') return false
  const trimmed = logoBase64.trim()
  if (!trimmed.startsWith('data:image/')) return false

  try {
    const semiIdx = trimmed.indexOf(';')
    const slashIdx = trimmed.indexOf('/')
    if (slashIdx === -1 || semiIdx === -1 || semiIdx <= slashIdx) return false

    const rawFmt = trimmed.substring(slashIdx + 1, semiIdx).toUpperCase()
    let jsPdfFmt: 'PNG' | 'JPEG' | 'WEBP' | null = null
    if (rawFmt === 'PNG') jsPdfFmt = 'PNG'
    else if (rawFmt === 'JPEG' || rawFmt === 'JPG') jsPdfFmt = 'JPEG'
    else if (rawFmt === 'WEBP') jsPdfFmt = 'WEBP'

    if (!jsPdfFmt) return false
    doc.addImage(trimmed, jsPdfFmt, x, y, w, h)
    return true
  } catch (err) {
    console.warn('No se pudo insertar el logo en el PDF (se continúa sin logo):', err)
    return false
  }
}

/**
 * Limpia el nombre de archivo y descarga el PDF de manera confiable
 * usando Blob + <a download> (compatible con Chrome, Edge, Safari y PWA) con respaldo en doc.save().
 */
export function safeSavePDF(doc: jsPDF, rawFileName: string): void {
  const cleanBase = String(rawFileName || 'Documento')
    .replace(/\.pdf$/i, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90) || 'Documento'

  const fileName = `${cleanBase}.pdf`

  try {
    const blob = doc.output('blob')
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.style.display = 'none'
    document.body.appendChild(link)
    link.click()
    setTimeout(() => {
      try {
        document.body.removeChild(link)
        URL.revokeObjectURL(url)
      } catch {}
    }, 1500)
  } catch (err) {
    console.warn('Fallback a doc.save por error en Blob download:', err)
    doc.save(fileName)
  }
}

/**
 * Imprime o guarda como PDF un documento HTML completo sin depender de popups bloqueados
 * por el navegador ni cerrar prematuramente la ventana antes de imprimir.
 */
export function printHtmlDocumentSafely(htmlContent: string): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return

  // Eliminar cualquier script de window.close() automático que cierre la vista previa antes de tiempo
  const sanitizedHtml = htmlContent.replace(
    /<script>[\s\S]*?window\.print\(\)[\s\S]*?<\/script>/gi,
    ''
  )

  try {
    const iframe = document.createElement('iframe')
    iframe.style.position = 'fixed'
    iframe.style.right = '0'
    iframe.style.bottom = '0'
    iframe.style.width = '0'
    iframe.style.height = '0'
    iframe.style.border = '0'
    iframe.style.visibility = 'hidden'
    document.body.appendChild(iframe)

    const iframeDoc = iframe.contentWindow?.document
    if (!iframeDoc || !iframe.contentWindow) {
      document.body.removeChild(iframe)
      throw new Error('No se pudo inicializar el visor de impresión interno')
    }

    iframeDoc.open()
    iframeDoc.write(sanitizedHtml)
    iframeDoc.close()

    const triggerPrint = () => {
      try {
        iframe.contentWindow?.focus()
        iframe.contentWindow?.print()
      } catch (e) {
        console.error('Error al invocar impresión desde iframe:', e)
      } finally {
        setTimeout(() => {
          try {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
          } catch {}
        }, 60000)
      }
    }

    // Esperar brevemente a que carguen imágenes (logo y firmas) antes de abrir el diálogo de impresión
    const imgs = Array.from(iframeDoc.images || [])
    if (imgs.length === 0) {
      setTimeout(triggerPrint, 250)
      return
    }

    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      setTimeout(triggerPrint, 200)
    }

    let remaining = imgs.length
    const onOneDone = () => {
      remaining -= 1
      if (remaining <= 0) finish()
    }

    imgs.forEach((img) => {
      if (img.complete) {
        onOneDone()
      } else {
        img.onload = onOneDone
        img.onerror = onOneDone
      }
    })

    // Timeout de seguridad para no quedarse esperando nunca
    setTimeout(finish, 1800)
  } catch (err) {
    // Respaldo: intentar nueva pestaña SIN window.close() inmediato
    const printWindow = window.open('', '_blank', 'width=900,height=1100')
    if (!printWindow) {
      alert('Tu navegador bloqueó la ventana de impresión. Usa el botón "Exportar PDF" o permite ventanas emergentes para este sitio.')
      return
    }
    printWindow.document.open()
    printWindow.document.write(
      sanitizedHtml + `<script>window.onload = function(){ setTimeout(function(){ window.print(); }, 300); };</script>`
    )
    printWindow.document.close()
  }
}
