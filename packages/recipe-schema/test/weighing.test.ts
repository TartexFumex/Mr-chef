import { describe, expect, it } from 'vitest'
import {
  AiRecipeSchema,
  aiToRecipe,
  canWeigh,
  defaultSystemPrompt,
  densityOf,
  findIngredientIn,
  getRobot,
  ingredientGrams,
  renderSystemPrompt,
  systemPromptFor,
  toMcPayload,
} from '../src'

const prog = (type: string, weightGrams: number | null = null) => ({ type, timeSeconds: null, temperature: null, speed: null, reverse: null, weightGrams })

const ai = {
  title: 'Crêpes',
  description: '',
  hintsAndTips: '',
  complexity: 'facile',
  categories: [],
  servings: { amount: 4, unit: 'portions' },
  preparationMinutes: 10,
  totalMinutes: 30,
  nutritionPerServing: { calories: 200, carbohydrate: 30, fat: 8, protein: 6 },
  ingredientGroups: [
    {
      name: 'Pâte',
      ingredients: [
        { name: 'Farine', amount: '250', unit: 'g' },
        { name: 'Lait', amount: '500', unit: 'ml' },
        { name: 'Lait de coco', amount: '100', unit: 'ml' },
        { name: 'Huile', amount: '2', unit: 'c.s.' },
        { name: 'Œufs', amount: '3', unit: 'unité' },
        { name: 'Sel', amount: '1', unit: 'pincée' },
        { name: 'Vanille liquide', amount: '1', unit: 'c.c.' },
      ],
    },
  ],
  steps: [
    { title: 'Peser la farine', description: 'Versez la farine dans le bol.', program: prog('scale', 250) },
    { title: 'Peser le lait', description: 'Versez le lait dans le bol.', program: prog('scale', 500) },
    { title: 'Peser le lait de coco', description: '', program: prog('scale') },
    { title: 'Peser l’huile', description: '', program: prog('scale', 28) },
    { title: 'Peser la vanille liquide', description: '', program: prog('scale', 5) },
    { title: 'Mélanger', description: '', program: { ...prog('customized'), timeSeconds: 30, speed: 4 } },
  ],
}

describe('masses volumiques', () => {
  it('estime le poids des ingrédients en volume', () => {
    expect(densityOf('Lait demi-écrémé')).toBe(1.03)
    expect(densityOf('Lait de coco')).toBe(1)
    expect(densityOf('Huile d’olive')).toBe(0.92)
    expect(densityOf('Miel de fleurs')).toBe(1.4)
    expect(densityOf('Persil')).toBe(1) // « sel » n'est pas un mot de « persil »
    expect(ingredientGrams({ name: 'Lait', amount: '500', unit: 'ml' })).toBe(515)
    expect(ingredientGrams({ name: 'Miel', amount: '2', unit: 'c.s.' })).toBe(42)
    expect(ingredientGrams({ name: 'Beurre', amount: '80', unit: 'g' })).toBe(80)
    expect(ingredientGrams({ name: 'Œufs', amount: '3', unit: 'unité' })).toBeUndefined()
    expect(ingredientGrams({ name: 'Sel', amount: '1', unit: 'pincée' })).toBeUndefined()
  })

  it('retrouve l’ingrédient le plus précis cité dans une étape', () => {
    const list = [{ name: 'Lait' }, { name: 'Lait de coco' }]
    expect(findIngredientIn('Peser le lait de coco', list)?.name).toBe('Lait de coco')
    expect(findIngredientIn('Peser le lait', list)?.name).toBe('Lait')
    expect(findIngredientIn('Peser la farine', list)).toBeUndefined()
  })
})

describe('pesée au robot', () => {
  it('sait quels robots pèsent étape par étape', () => {
    expect(canWeigh(getRobot('connect'))).toBe(true)
    expect(canWeigh(getRobot('smart'))).toBe(true)
    expect(canWeigh(getRobot('compact'))).toBe(true)
    expect(canWeigh(getRobot('edition-plus'))).toBe(true)
    expect(canWeigh(getRobot('mc4'))).toBe(false)
    expect(canWeigh(getRobot('none'))).toBe(false)
  })

  it('ajoute les consignes de pesée au prompt, même personnalisé, si le robot a une balance', () => {
    const fr = renderSystemPrompt(defaultSystemPrompt('fr'), getRobot('compact'), 'fr')
    expect(fr).toContain('Pesée des ingrédients')
    expect(fr).toContain('(50 à 3000 g)')
    expect(fr).toContain('au moins 50 g')
    expect(fr).toContain('lait 1,03')
    expect(renderSystemPrompt('Mon prompt', getRobot('connect'), 'en')).toContain('Weighing ingredients')
    expect(renderSystemPrompt(defaultSystemPrompt('fr'), getRobot('mc4'), 'fr')).not.toContain('Pesée des ingrédients')
    // Sans robot : jamais de pesée, même avec un prompt personnalisé ou le réglage activé.
    expect(systemPromptFor(getRobot('none'), 'Mon prompt', 'fr', { weighing: true })).not.toContain('Pesée')
    expect(systemPromptFor(getRobot('connect'), null, 'fr', { weighing: true })).toContain('Pesée des ingrédients')
    expect(systemPromptFor(getRobot('connect'), null, 'fr', { weighing: false })).not.toContain('Pesée des ingrédients')
    expect(renderSystemPrompt(defaultSystemPrompt('fr'), getRobot('connect'), 'fr', { weighing: false })).not.toContain('Pesée des ingrédients')
  })

  it('corrige les poids des liquides et retire les pesées trop légères', () => {
    const { recipe } = aiToRecipe(AiRecipeSchema.parse(ai), getRobot('connect'))
    const w = recipe.steps.map((s) => (s.mode?.type === 'scale' ? s.mode.settings.weight : null))
    // Farine telle quelle ; lait 500 ml recopié en grammes -> 515 ; lait de coco sans poids -> 100 ;
    // huile (28 g) et vanille (5 g) sous 50 g : étapes gardées sans pesée.
    expect(w).toEqual([250, 515, 100, null, null, null])
    expect(recipe.steps[3]!.title).toBe('Peser l’huile')
    // Poids arrondi au pas de 5 g de la balance : 480 ml de lait = 494 g -> 495 g.
    const lait = { ...ai, ingredientGroups: [{ name: 'Pâte', ingredients: [{ name: 'Lait', amount: '480', unit: 'ml' }] }], steps: [{ title: 'Peser le lait', description: '', program: prog('scale') }] }
    expect(aiToRecipe(AiRecipeSchema.parse(lait), getRobot('compact')).recipe.steps[0]!.mode?.settings.weight).toBe(495)
    const ia = { ...ai, steps: [{ title: 'Peser le beurre', description: '', program: prog('scale', 123) }] }
    expect(aiToRecipe(AiRecipeSchema.parse(ia), getRobot('connect')).recipe.steps[0]!.mode?.settings.weight).toBe(125)
    // Sans robot : aucune étape ne garde de programme de pesée.
    expect(aiToRecipe(AiRecipeSchema.parse(ai), getRobot('none')).recipe.steps.every((s) => s.mode === null)).toBe(true)
  })

  it('envoie le poids cible de chaque pesée à Monsieur Cuisine', () => {
    const robot = getRobot('connect')
    const { recipe } = aiToRecipe(AiRecipeSchema.parse(ai), robot)
    const step = toMcPayload(recipe, robot, 'draft').servingSizes[0]!.steps[1]!
    expect(step.description).toBe('Versez le lait dans le bol.')
    expect(step.mode).toMatchObject({ type: 'scale', deviceSettings: [{ weight: 515 }] })
    // Le texte est obligatoire pour la balance : repris du titre s'il manque.
    expect(toMcPayload(recipe, robot, 'draft').servingSizes[0]!.steps[2]!.description).toBe('Peser le lait de coco')
  })
})
