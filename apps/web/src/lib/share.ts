import { RecipeSchema, getRobot, newKey, type Recipe, type RobotId } from '@mr-chef/recipe-schema'
import { db } from '../db/db'
import { createRecipeRecord } from './recipes'
import { canCompress, fromB64Url, pipe, toB64Url } from './transfer'

/**
 * Partage d'une recette entre téléphones, sans serveur.
 *
 * La recette (sans photo ni identifiants internes) est compressée puis encodée dans le
 * fragment du lien (#/partage?r=…) : rien ne transite par un serveur, et le lien
 * fonctionne aussi dans un QR code.
 */

export interface SharedRecipe {
  recipe: Recipe
  robotId: RobotId
  tags: string[]
}

interface Payload {
  r: unknown
  b: string
  t?: string[]
}

/** Au-delà, le QR code devient trop dense pour être lu de façon fiable sur un écran de téléphone. */
export const QR_MAX_LENGTH = 1600

/** Retire les clés locales et identifiants Monsieur Cuisine : inutiles chez le destinataire. */
function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strip)
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) {
      if (k === 'key' || k === 'remoteId') continue
      out[k] = strip(v)
    }
    return out
  }
  return value
}

/** Redonne des clés locales neuves aux groupes, ingrédients et étapes. */
function rehydrate(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object') return raw
  const r = raw as Record<string, unknown>
  const groups = Array.isArray(r.ingredientGroups) ? r.ingredientGroups : []
  const steps = Array.isArray(r.steps) ? r.steps : []
  return {
    ...r,
    ingredientGroups: groups.map((g: Record<string, unknown>) => ({
      ...g,
      key: newKey('g'),
      ingredients: (Array.isArray(g.ingredients) ? g.ingredients : []).map((i: Record<string, unknown>) => ({ ...i, key: newKey('i') })),
    })),
    steps: steps.map((s: Record<string, unknown>) => ({ ...s, key: newKey('s') })),
  }
}

/** Code compact : « 1 » + base64url(deflate(JSON)), ou « 0 » + base64url(JSON) sans compression. */
export async function encodeShare(input: SharedRecipe): Promise<string> {
  const payload: Payload = { r: strip(input.recipe), b: input.robotId }
  if (input.tags.length) payload.t = input.tags
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  if (canCompress()) return '1' + toB64Url(await pipe(bytes, new CompressionStream('deflate-raw')))
  return '0' + toB64Url(bytes)
}

export class ShareError extends Error {
  constructor(public readonly code: 'unreadable' | 'old_browser') {
    super(code)
    this.name = 'ShareError'
  }
}

export async function decodeShare(code: string): Promise<SharedRecipe> {
  const c = code.trim()
  const format = c[0]
  if (format !== '0' && format !== '1') throw new ShareError('unreadable')
  if (format === '1' && !canCompress()) throw new ShareError('old_browser')
  let payload: Payload
  try {
    let bytes = fromB64Url(c.slice(1))
    if (format === '1') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'))
    payload = JSON.parse(new TextDecoder().decode(bytes)) as Payload
  } catch {
    throw new ShareError('unreadable')
  }
  const parsed = RecipeSchema.safeParse(rehydrate(payload?.r))
  if (!parsed.success) throw new ShareError('unreadable')
  const tags = Array.isArray(payload.t) ? payload.t.filter((t): t is string => typeof t === 'string').slice(0, 20) : []
  return { recipe: parsed.data, robotId: getRobot(payload.b).id, tags }
}

/** Lien qui ouvre l'aperçu de la recette partagée ; le code reste dans le fragment (#). */
export function shareLink(code: string): string {
  return `${location.origin}${location.pathname}#/partage?r=${code}`
}

/** Accepte un lien de partage complet ; renvoie le code, ou null si ce n'en est pas un. */
export function extractShareCode(text: string): string | null {
  const m = text.trim().match(/#\/partage\?(?:.*&)?r=([A-Za-z0-9_-]+)/)
  return m ? m[1]! : null
}

/** Ajoute la recette reçue à la bibliothèque locale. */
export async function saveSharedRecipe(s: SharedRecipe): Promise<string> {
  const id = await createRecipeRecord({ recipe: s.recipe, robotId: s.robotId, origin: { provider: 'import', model: null, prompt: null } })
  if (s.tags.length) await db.recipes.update(id, { tags: s.tags })
  return id
}
