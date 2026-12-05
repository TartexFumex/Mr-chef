import { describe, expect, it } from 'vitest'
import {
  aiToRecipe,
  AiRecipeSchema,
  buildAiJsonSchema,
  canPublish,
  emptyRecipe,
  fitRecipeToRobot,
  getRobot,
  newKey,
  robotFromDeviceTypeId,
  systemPromptFor,
} from '../src'

const manual = getRobot('none')

describe('mode « Sans robot »', () => {
  it('est un profil sans programme et non publiable', () => {
    expect(manual.manual).toBe(true)
    expect(manual.modes).toEqual([])
    expect(canPublish(manual)).toBe(false)
    expect(canPublish(getRobot('connect'))).toBe(true)
    expect(robotFromDeviceTypeId(0)).toBeUndefined()
  })

  it('interdit tout programme dans le schéma IA', () => {
    const schema = buildAiJsonSchema(manual) as { properties: { steps: { items: { properties: { program: unknown } } } } }
    expect(schema.properties.steps.items.properties.program).toEqual({ type: 'null' })
  })

  it('envoie des consignes de cuisine manuelle, même avec un prompt personnalisé', () => {
    const fr = systemPromptFor(manual, 'Prompt perso pour {{robot}}', 'fr')
    expect(fr).toContain('sans robot')
    expect(fr).not.toContain('Prompt perso')
    expect(systemPromptFor(manual, null, 'en')).toContain('without a kitchen robot')
    expect(systemPromptFor(getRobot('connect'), 'Pour {{robot}}', 'fr', { weighing: false })).toBe('Pour Monsieur Cuisine Connect')
  })

  it('retire les programmes des étapes en passant sans robot', () => {
    const recipe = {
      ...emptyRecipe(),
      steps: [{ key: newKey('s'), title: 'Cuire', description: '', mode: { type: 'customized' as const, settings: { time: 600, temperature: 100, speed: 1 } } }],
    }
    const { recipe: fitted, fixes } = fitRecipeToRobot(recipe, manual)
    expect(fitted.steps[0]!.mode).toBeNull()
    expect(fixes.map((f) => f.kind)).toEqual(['unavailable'])
  })

  it('ignore un programme renvoyé malgré tout par l’IA', () => {
    const ai = AiRecipeSchema.parse({
      title: 'Soupe',
      servings: { amount: 2, unit: 'portions' },
      ingredientGroups: [],
      steps: [{ title: 'Cuire', description: 'Dans une casserole, 20 min à feu moyen.', program: { type: 'customized', timeSeconds: 60 } }],
    })
    expect(aiToRecipe(ai, manual).recipe.steps[0]!.mode).toBeNull()
  })
})
