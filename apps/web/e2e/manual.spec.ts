import { expect, test } from '@playwright/test'

const MANUAL_RECIPE = {
  title: 'Omelette aux herbes',
  description: 'Rapide et moelleuse.',
  hintsAndTips: '',
  complexity: 'facile',
  categories: ['Végétarien'],
  servings: { amount: 2, unit: 'portions' },
  preparationMinutes: 5,
  totalMinutes: 10,
  nutritionPerServing: { calories: 250, carbohydrate: 1, fat: 19, protein: 17 },
  ingredientGroups: [{ name: 'Ingrédients', ingredients: [{ name: 'Œufs', amount: '4', unit: 'unité' }] }],
  steps: [
    { title: 'Battre', description: 'Battre les œufs au fouet dans un saladier.', program: null },
    { title: 'Cuire', description: 'Cuire 4 min dans une poêle à feu moyen.', program: null },
  ],
}

test('mode sans robot : consignes manuelles, pas de programme ni de publication', async ({ page }) => {
  let system = ''
  await page.route('https://api.mistral.ai/v1/models', (r) => r.fulfill({ json: { data: [{ id: 'mistral-large-latest' }] } }))
  await page.route('https://api.mistral.ai/v1/chat/completions', (r) => {
    const body = r.request().postDataJSON() as { messages: { role: string; content: string }[] }
    system = body.messages.find((m) => m.role === 'system')?.content ?? ''
    return r.fulfill({ json: { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(MANUAL_RECIPE) } }] } })
  })
  await page.goto('./#/onboarding')
  await page.getByRole('button', { name: /Passer : je publierai plus tard/ }).click()
  await page.getByRole('button', { name: /Passer : recettes en local seulement/ }).click()
  await page.getByText('Sans robot', { exact: true }).click()
  await page.getByRole('button', { name: 'Continuer' }).click()
  await page.getByLabel(/Clé API Mistral/).fill('test-key-123456')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await page.getByRole('button', { name: 'Commencer à cuisiner' }).click()

  await expect(page.getByRole('link', { name: 'Sans robot' })).toBeVisible()
  await page.getByPlaceholder(/Décrivez votre envie/).fill('Une omelette')
  await page.getByRole('button', { name: 'Générer la recette' }).click()

  await expect(page.getByLabel('Titre', { exact: true })).toHaveValue(MANUAL_RECIPE.title)
  expect(system).toContain('sans robot culinaire')
  await expect(page.getByRole('button', { name: /Programme du robot/ })).toHaveCount(0)
  await expect(page.getByText('Sans robot : pas de publication sur Monsieur Cuisine.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Publier/ })).toHaveCount(0)
})
