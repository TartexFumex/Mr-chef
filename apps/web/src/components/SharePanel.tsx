import { useEffect, useState } from 'react'
import { renderSVG } from 'uqr'
import type { RecipeRecord } from '../db/db'
import { useT } from '../i18n'
import { encodeShare, QR_MAX_LENGTH, shareLink } from '../lib/share'
import { ChefSays } from './Chef'
import { Dialog } from './Dialog'
import { Icon } from './Icon'
import { toast } from './toast'

/** Partage d'une recette : QR code à scanner, lien à copier, ou partage natif du téléphone. */
export function SharePanel({ rec, open, onClose }: { rec: RecipeRecord; open: boolean; onClose: () => void }) {
  const t = useT()
  const [link, setLink] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    void encodeShare({ recipe: rec.recipe, robotId: rec.robotId, tags: rec.tags ?? [] }).then((code) => alive && setLink(shareLink(code)))
    return () => {
      alive = false
    }
  }, [open, rec.recipe, rec.robotId, rec.tags])

  const svg = link && link.length <= QR_MAX_LENGTH ? renderSVG(link, { ecc: 'L', border: 3, pixelSize: 6, blackColor: '#16261E', whiteColor: '#FFFFFF' }) : null
  const canShare = typeof navigator.share === 'function'

  async function send() {
    if (!link) return
    try {
      await navigator.share({ title: rec.recipe.title, text: t.share.text(rec.recipe.title), url: link })
    } catch {
      /* partage annulé */
    }
  }

  function copy() {
    if (link) void navigator.clipboard?.writeText(link).then(() => toast(t.share.copied))
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t.share.title}
      actions={
        <>
          <button type="button" className="btn" disabled={!link} onClick={copy}>
            <Icon name="copy" /> {t.share.copy}
          </button>
          {canShare && (
            <button type="button" className="btn primary" disabled={!link} onClick={() => void send()}>
              <Icon name="share" /> {t.share.send}
            </button>
          )}
          {!canShare && (
            <button type="button" className="btn primary" onClick={onClose}>
              {t.common.close}
            </button>
          )}
        </>
      }
    >
      <div className="stack share">
        {svg ? (
          <>
            <ChefSays size={40}>{t.share.scan}</ChefSays>
            <div className="qr share-qr" role="img" aria-label={t.share.qrLabel} dangerouslySetInnerHTML={{ __html: svg }} />
          </>
        ) : (
          link && <ChefSays size={40}>{t.share.tooLong}</ChefSays>
        )}
        {rec.imageId && <p className="muted small" style={{ textAlign: 'center', margin: 0 }}>{t.share.noPhoto}</p>}
      </div>
    </Dialog>
  )
}
