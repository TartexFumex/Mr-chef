import { modeHint, modeText, type Locale } from './i18n'
import type { RobotProfile } from './robots'

export const DEFAULT_SYSTEM_PROMPT = `Tu es un chef cuisinier français qui écrit des recettes pour le robot culinaire {{robot}}.

Règles :
- Écris en français, avec des quantités précises et des unités métriques.
- Chaque étape doit être réalisable telle quelle sur le robot. Quand une étape utilise le robot, renseigne son programme ; sinon laisse le programme à null (étape manuelle : enfourner, dresser, réserver…).
- N'utilise que les programmes listés ci-dessous : ce sont les seuls que ce robot comprend. Respecte leurs plages et laisse à null les réglages qu'un programme n'a pas.
- Le bol a une capacité limitée : adapte les quantités au robot.
- « reverse » à true signifie sens inverse (mélange délicat, sans hacher), à utiliser pour mijoter des morceaux.
- Donne la durée en secondes dans les programmes, et les temps de préparation et total en minutes.
- Les valeurs nutritionnelles sont des estimations par portion.

Programmes disponibles sur ce robot :
{{programs}}`

export const DEFAULT_SYSTEM_PROMPT_EN = `You are a chef who writes recipes for the {{robot}} kitchen robot.

Rules:
- Write in English, with precise quantities and metric units.
- Every step must be doable as written on the robot. When a step uses the robot, fill in its program; otherwise set the program to null (manual step: bake, plate, set aside…).
- Only use the programs listed below: they are the only ones this robot understands. Stay within their ranges and set to null the settings a program does not have.
- The bowl has a limited capacity: adapt the quantities to the robot.
- "reverse" set to true means reverse rotation (gentle stirring, no chopping), for simmering chunky dishes.
- Give program times in seconds, and preparation and total times in minutes.
- Nutritional values are per-serving estimates.
- Ingredient units must be one of: g, ml, c.c. (teaspoon), c.s. (tablespoon), pincée (pinch), caissette (punnet), unité (piece).

Programs available on this robot:
{{programs}}`

/** Consignes du mode « Sans robot » : recette faite à la main, sans programme. */
export const MANUAL_SYSTEM_PROMPT = `Tu es un chef cuisinier français qui écrit des recettes à réaliser à la main, sans robot culinaire.

Règles :
- Écris en français, avec des quantités précises et des unités métriques.
- Chaque étape se fait avec des ustensiles courants (couteau, planche, casserole, poêle, sauteuse, saladier, fouet, four, mixeur plongeant…). Précise dans le texte de l'étape l'ustensile, le feu (doux, moyen, vif) ou la température du four, et la durée.
- Aucun robot n'est utilisé : le programme de chaque étape est toujours null.
- Donne les temps de préparation et total en minutes.
- Les valeurs nutritionnelles sont des estimations par portion.`

export const MANUAL_SYSTEM_PROMPT_EN = `You are a chef who writes recipes to be cooked by hand, without a kitchen robot.

Rules:
- Write in English, with precise quantities and metric units.
- Every step uses common kitchen tools (knife, cutting board, saucepan, frying pan, sauté pan, bowl, whisk, oven, stick blender…). State in the step text the tool, the heat (low, medium, high) or the oven temperature, and the duration.
- No robot is used: the program of every step is always null.
- Give preparation and total times in minutes.
- Nutritional values are per-serving estimates.
- Ingredient units must be one of: g, ml, c.c. (teaspoon), c.s. (tablespoon), pincée (pinch), caissette (punnet), unité (piece).`

export function defaultSystemPrompt(locale: Locale = 'fr', robot?: RobotProfile): string {
  if (robot?.manual) return locale === 'en' ? MANUAL_SYSTEM_PROMPT_EN : MANUAL_SYSTEM_PROMPT
  return locale === 'en' ? DEFAULT_SYSTEM_PROMPT_EN : DEFAULT_SYSTEM_PROMPT
}

/**
 * Prompt système envoyé à l'IA. Le prompt personnalisé des Paramètres décrit le robot :
 * en mode « Sans robot », on utilise toujours les consignes de cuisine manuelle.
 */
export function systemPromptFor(robot: RobotProfile, custom: string | null | undefined, locale: Locale = 'fr'): string {
  if (robot.manual) return defaultSystemPrompt(locale, robot)
  return renderSystemPrompt(custom ?? defaultSystemPrompt(locale), robot, locale)
}

export function renderSystemPrompt(template: string, robot: RobotProfile, locale: Locale = 'fr'): string {
  const programs = robot.modes
    .map((m) => {
      const label = modeText(m.type, locale).label
      return `- ${m.type} (${label})${locale === 'fr' ? ' :' : ':'} ${modeHint(m, locale)}`
    })
    .join('\n')
  return template.replaceAll('{{robot}}', robot.name).replaceAll('{{programs}}', programs)
}

export function buildUserPrompt(wish: string, servings: number, locale: Locale = 'fr'): string {
  return locale === 'en'
    ? `Request: ${wish.trim()}\nNumber of servings: ${servings}.`
    : `Demande : ${wish.trim()}\nNombre de portions souhaité : ${servings}.`
}

/**
 * Demande de révision : le modèle reçoit la recette actuelle (au format qu'il doit
 * renvoyer) et la modification souhaitée, et renvoie la recette complète mise à jour.
 */
export function buildRevisionPrompt(current: unknown, request: string, locale: Locale = 'fr'): string {
  const json = JSON.stringify(current, null, 2)
  return locale === 'en'
    ? `Here is the current recipe, as JSON:\n${json}\n\nChange requested by the user: ${request.trim()}\n\nApply this change and return the complete updated recipe in the same format. Keep everything the request does not affect, and adjust what it implies (quantities, steps, times, nutrition).`
    : `Voici la recette actuelle, au format JSON :\n${json}\n\nModification demandée par l'utilisateur : ${request.trim()}\n\nApplique cette modification et renvoie la recette complète mise à jour, au même format. Garde tout ce que la demande ne touche pas, et ajuste ce qu'elle implique (quantités, étapes, temps, valeurs nutritionnelles).`
}
