import type { Ingredient } from './recipe'

/**
 * Masses volumiques approximatives (g/ml), pour peser au robot un ingrédient donné en
 * volume. Mots-clés comparés sans accents ni majuscules, en français et en anglais ; le
 * premier qui apparaît dans le nom l'emporte, d'où les plus précis en tête.
 */
export const DENSITIES: { keys: string[]; density: number; label: { fr: string; en: string } }[] = [
  { keys: ['lait de coco', 'coconut milk'], density: 1.0, label: { fr: 'lait de coco', en: 'coconut milk' } },
  { keys: ['creme de coco', 'coconut cream'], density: 1.0, label: { fr: 'crème de coco', en: 'coconut cream' } },
  { keys: ['lait concentre', 'condensed milk'], density: 1.3, label: { fr: 'lait concentré sucré', en: 'condensed milk' } },
  { keys: ['lait', 'milk', 'babeurre', 'buttermilk'], density: 1.03, label: { fr: 'lait', en: 'milk' } },
  { keys: ['creme', 'cream'], density: 1.0, label: { fr: 'crème', en: 'cream' } },
  { keys: ['huile', 'oil'], density: 0.92, label: { fr: 'huile', en: 'oil' } },
  { keys: ['beurre fondu', 'melted butter', 'ghee'], density: 0.91, label: { fr: 'beurre fondu', en: 'melted butter' } },
  { keys: ['miel', 'honey'], density: 1.4, label: { fr: 'miel', en: 'honey' } },
  { keys: ['sirop', 'syrup', 'melasse', 'molasses'], density: 1.33, label: { fr: 'sirop', en: 'syrup' } },
  { keys: ['sauce soja', 'soy sauce', 'tamari'], density: 1.15, label: { fr: 'sauce soja', en: 'soy sauce' } },
  { keys: ['concentre de tomate', 'tomato paste'], density: 1.1, label: { fr: 'concentré de tomate', en: 'tomato paste' } },
  { keys: ['yaourt', 'yogurt', 'yoghurt', 'fromage blanc'], density: 1.03, label: { fr: 'yaourt', en: 'yogurt' } },
  { keys: ['farine', 'flour', 'maizena', 'fecule', 'cornstarch'], density: 0.55, label: { fr: 'farine', en: 'flour' } },
  { keys: ['sucre glace', 'icing sugar', 'powdered sugar'], density: 0.56, label: { fr: 'sucre glace', en: 'icing sugar' } },
  { keys: ['sucre', 'sugar'], density: 0.85, label: { fr: 'sucre', en: 'sugar' } },
  { keys: ['cacao', 'cocoa'], density: 0.5, label: { fr: 'cacao', en: 'cocoa' } },
  { keys: ['sel', 'salt'], density: 1.2, label: { fr: 'sel', en: 'salt' } },
  { keys: ['riz', 'rice'], density: 0.85, label: { fr: 'riz', en: 'rice' } },
  { keys: ['eau', 'water', 'bouillon', 'broth', 'stock', 'fond', 'vin', 'wine', 'biere', 'beer', 'jus', 'juice', 'vinaigre', 'vinegar', 'cafe', 'coffee', 'the', 'tea'], density: 1.0, label: { fr: 'eau, bouillon, vin, jus', en: 'water, stock, wine, juice' } },
]

/**
 * Poids en dessous duquel Mr Chef ne propose pas de pesée au robot : la balance
 * avance de 5 g en 5 g, trop grossier pour les petites quantités.
 */
export const WEIGH_MIN_GRAMS = 50
/** Résolution de la balance des robots, en grammes. */
export const WEIGH_STEP_GRAMS = 5

/** Contenance des cuillères, en ml. */
export const SPOON_ML: Record<string, number> = { 'c.s.': 15, 'c.c.': 5 }

/** Minuscules, sans accents ni apostrophes typographiques : sert à rapprocher des noms. */
export function foldName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .toLowerCase()
    .trim()
}

function hasWord(haystack: string, needle: string): boolean {
  const i = haystack.indexOf(needle)
  if (i < 0) return false
  // Mot entier : « the » ne doit pas trouver « thym », ni « sel » « persil ».
  const before = i === 0 ? ' ' : haystack[i - 1]!
  const after = haystack[i + needle.length] ?? ' '
  return !/[a-z0-9]/.test(before) && !/[a-z0-9]/.test(after)
}

/** Masse volumique approchée d'un ingrédient (1 par défaut : la plupart des liquides de cuisine). */
export function densityOf(name: string): number {
  const n = foldName(name)
  return DENSITIES.find((d) => d.keys.some((k) => hasWord(n, k)))?.density ?? 1
}

function parseAmount(amount: string): number | undefined {
  const s = amount.trim().replace(',', '.')
  const frac = s.match(/^(\d+)\s*\/\s*(\d+)$/)
  if (frac) return Number(frac[1]) / Number(frac[2])
  const n = Number(s)
  return Number.isFinite(n) && s !== '' ? n : undefined
}

/**
 * Poids en grammes d'un ingrédient de la liste, quand on peut l'estimer : grammes tels
 * quels, millilitres et cuillères convertis par la masse volumique. `undefined` pour ce
 * qui se compte (unités, pincées, caissettes) ou une quantité non numérique.
 */
export function ingredientGrams(i: Pick<Ingredient, 'name' | 'amount' | 'unit'>): number | undefined {
  const n = parseAmount(i.amount)
  if (n === undefined || n <= 0) return undefined
  if (i.unit === 'g') return Math.round(n)
  const ml = i.unit === 'ml' ? n : SPOON_ML[i.unit] !== undefined ? n * SPOON_ML[i.unit]! : undefined
  return ml === undefined ? undefined : Math.round(ml * densityOf(i.name))
}

/**
 * Ingrédient dont parle un texte d'étape (« Peser le lait de coco ») : celui dont le nom
 * complet y apparaît, le plus long en cas de doute (« lait de coco » plutôt que « lait »).
 */
export function findIngredientIn<T extends Pick<Ingredient, 'name'>>(text: string, ingredients: T[]): T | undefined {
  const t = foldName(text)
  let best: T | undefined
  let bestLen = 0
  for (const i of ingredients) {
    const n = foldName(i.name)
    if (n.length > bestLen && hasWord(t, n)) {
      best = i
      bestLen = n.length
    }
  }
  return best
}
