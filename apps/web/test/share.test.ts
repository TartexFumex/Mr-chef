import { beforeEach, describe, expect, it } from 'vitest'
import { emptyRecipe, newKey, type Recipe } from '@mr-chef/recipe-schema'
import { db } from '../src/db/db'
import { decodeShare, encodeShare, extractShareCode, QR_MAX_LENGTH, saveSharedRecipe, shareLink, ShareError } from '../src/lib/share'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

/** Recette réaliste : 3 groupes, 14 ingrédients, 8 étapes avec réglages du robot. */
function bigRecipe(): Recipe {
  const r = emptyRecipe({ title: 'Blanquette de veau à l’ancienne, riz pilaf', group: 'Viande' })
  r.description = 'Une blanquette crémeuse et parfumée, comme chez grand-mère, entièrement préparée au robot.'
  r.hintsAndTips = 'Pour une sauce plus nappante, ajoutez un jaune d’œuf hors du feu. Se réchauffe très bien le lendemain.'
  r.nutrients = { calories: 520, carbohydrate: 38, fat: 24, protein: 36 }
  const names = ['Épaule de veau', 'Carottes', 'Oignon', 'Champignons de Paris', 'Bouquet garni', 'Beurre', 'Farine', 'Crème fraîche', 'Citron', 'Riz basmati', 'Bouillon de volaille', 'Sel', 'Poivre', 'Clous de girofle']
  r.ingredientGroups = [0, 1, 2].map((g) => ({
    key: newKey('g'),
    remoteId: 1000 + g,
    name: ['Viande', 'Sauce', 'Riz'][g]!,
    ingredients: names.slice(g * 5, g * 5 + 5).map((name, i) => ({ key: newKey('i'), remoteId: 2000 + i, name, amount: String(50 * (i + 1)), unit: 'g' as const })),
  }))
  r.steps = Array.from({ length: 8 }, (_, i) => ({
    key: newKey('s'),
    remoteId: 3000 + i,
    title: `Étape ${i + 1} : préparation`,
    description: 'Mettre les ingrédients dans le bol, puis mixer jusqu’à obtenir une texture homogène. Racler les parois avec la spatule.',
    mode: { type: 'cooking', settings: { time: 300, temperature: 100, speed: 1, clockwise: false } },
  }))
  return r
}

describe('partage de recette', () => {
  it('encode puis décode la recette, sans clés internes, avec le robot et les mots-clés', async () => {
    const recipe = bigRecipe()
    const code = await encodeShare({ recipe, robotId: 'smart', tags: ['Plat', 'Hiver'] })
    expect(code).toMatch(/^1[A-Za-z0-9_-]+$/)
    const back = await decodeShare(code)
    expect(back.robotId).toBe('smart')
    expect(back.tags).toEqual(['Plat', 'Hiver'])
    expect(back.recipe.title).toBe(recipe.title)
    expect(back.recipe.steps[3]!.mode).toEqual(recipe.steps[3]!.mode)
    expect(back.recipe.ingredientGroups[1]!.ingredients[2]!.name).toBe(recipe.ingredientGroups[1]!.ingredients[2]!.name)
    expect(back.recipe.ingredientGroups[0]!.remoteId).toBeUndefined()
    expect(back.recipe.steps[0]!.key).toBeTruthy()
  })

  it('tient dans un QR code lisible pour une recette complète', async () => {
    const link = shareLink(await encodeShare({ recipe: bigRecipe(), robotId: 'connect', tags: [] }))
    console.log('longueur du lien :', link.length)
    expect(link.length).toBeLessThan(QR_MAX_LENGTH)
  })

  it('retrouve le code dans un lien et refuse un code abîmé', async () => {
    const code = await encodeShare({ recipe: emptyRecipe(), robotId: 'connect', tags: [] })
    expect(extractShareCode(`https://x.test/app/#/partage?r=${code}`)).toBe(code)
    expect(extractShareCode('https://x.test/#/importer?c=abc')).toBeNull()
    await expect(decodeShare(code.slice(0, 10))).rejects.toBeInstanceOf(ShareError)
    await expect(decodeShare('xyz')).rejects.toBeInstanceOf(ShareError)
  })

  it('ajoute la recette reçue à la bibliothèque', async () => {
    const id = await saveSharedRecipe({ recipe: bigRecipe(), robotId: 'compact', tags: ['Reçue'] })
    const rec = await db.recipes.get(id)
    expect(rec?.robotId).toBe('compact')
    expect(rec?.tags).toEqual(['Reçue'])
    expect(rec?.origin.provider).toBe('import')
    expect(rec?.sync.remoteId).toBeNull()
  })
})
