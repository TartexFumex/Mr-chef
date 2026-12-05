import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { getRobot } from '@mr-chef/recipe-schema'
import { ChefSays } from '../components/Chef'
import { Icon } from '../components/Icon'
import { toast } from '../components/toast'
import { TopBar } from '../components/TopBar'
import { useT } from '../i18n'
import { decodeShare, saveSharedRecipe, ShareError, type SharedRecipe } from '../lib/share'
import { useSettings } from '../lib/settings'
import { RecipeBody } from './RecipeView'

/** Aperçu d'une recette reçue par lien ou QR code, avant de l'ajouter à la bibliothèque. */
export function Shared() {
  const t = useT()
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const settings = useSettings()
  const code = params.get('r') ?? ''
  const [result, setResult] = useState<{ code: string; shared?: SharedRecipe; error?: 'invalid' | 'oldBrowser' } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    decodeShare(code)
      .then((shared) => alive && setResult({ code, shared }))
      .catch((err) => alive && setResult({ code, error: err instanceof ShareError && err.code === 'old_browser' ? 'oldBrowser' : 'invalid' }))
    return () => {
      alive = false
    }
  }, [code])

  const current = result?.code === code ? result : null
  const shared = current?.shared ?? null
  const error = current?.error ? t.share[current.error] : null

  async function add() {
    if (!shared) return
    setBusy(true)
    try {
      const id = await saveSharedRecipe(shared)
      toast(t.share.added)
      navigate(`/recette/${id}`, { replace: true })
    } finally {
      setBusy(false)
    }
  }

  const otherRobot = shared && settings?.robotId && settings.robotId !== shared.robotId

  return (
    <>
      <TopBar title={t.share.received} back="/recettes" />
      <main className="main recipe-view">
        {error && (
          <ChefSays size={44}>
            <span role="alert">{error}</span>
          </ChefSays>
        )}
        {shared && (
          <>
            <div className="stack">
              <ChefSays size={44}>{t.share.chefReceived}</ChefSays>
              {otherRobot && (
                <p className="notice warn small">
                  {getRobot(shared.robotId).manual ? t.share.manualRecipe : t.share.otherRobot(getRobot(shared.robotId).name)}
                </p>
              )}
            </div>
            <RecipeBody
              recipe={shared.recipe}
              robotId={shared.robotId}
              actions={
                <>
                  <button type="button" className="btn" onClick={() => navigate('/recettes', { replace: true })}>
                    <Icon name="close" /> {t.common.cancel}
                  </button>
                  <button type="button" className="btn primary" disabled={busy} onClick={() => void add()}>
                    <Icon name="download" /> {t.share.add}
                  </button>
                </>
              }
              below={null}
            />
          </>
        )}
      </main>
    </>
  )
}
