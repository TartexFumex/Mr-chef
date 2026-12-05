import { DENSITIES, SPOON_ML, WEIGH_MIN_GRAMS, WEIGH_STEP_GRAMS } from './density'
import { modeHint, modeText, type Locale } from './i18n'
import { canWeigh, modeSpec, type RobotProfile } from './robots'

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

export interface PromptOptions {
  /** Proposer une étape de pesée par ingrédient quand le robot a une balance (oui par défaut). */
  weighing?: boolean
}

/**
 * Prompt système envoyé à l'IA. Le prompt personnalisé des Paramètres décrit le robot :
 * en mode « Sans robot », on utilise toujours les consignes de cuisine manuelle (jamais de pesée).
 */
export function systemPromptFor(robot: RobotProfile, custom: string | null | undefined, locale: Locale = 'fr', opts: PromptOptions = {}): string {
  if (robot.manual) return defaultSystemPrompt(locale, robot)
  return renderSystemPrompt(custom ?? defaultSystemPrompt(locale), robot, locale, opts)
}

export function renderSystemPrompt(template: string, robot: RobotProfile, locale: Locale = 'fr', opts: PromptOptions = {}): string {
  const programs = robot.modes
    .map((m) => {
      const label = modeText(m.type, locale).label
      return `- ${m.type} (${label})${locale === 'fr' ? ' :' : ':'} ${modeHint(m, locale)}`
    })
    .join('\n')
  const out = template.replaceAll('{{robot}}', robot.name).replaceAll('{{programs}}', programs)
  // Ajouté après le modèle (même personnalisé) pour que la consigne suive le robot choisi.
  const weighing = opts.weighing !== false ? weighingRules(robot, locale) : ''
  return weighing ? `${out}\n\n${weighing}` : out
}

/**
 * Consignes de pesée pour un robot à balance : une étape `scale` par ingrédient versé
 * dans le bol, liquides compris (conversion ml → g par la masse volumique).
 */
export function weighingRules(robot: RobotProfile, locale: Locale = 'fr'): string {
  if (!canWeigh(robot)) return ''
  const w = modeSpec(robot, 'scale')!.weight!
  const fr = locale === 'fr'
  const dec = (n: number) => (fr ? String(n).replace('.', ',') : String(n))
  const densities = DENSITIES.map((d) => `${d.label[locale]} ${dec(d.density)}`).join(' ; ')
  return fr
    ? `Pesée des ingrédients (ce robot a une balance intégrée) :
- Avant d'incorporer un ingrédient dans le bol, ajoute une étape « scale » pour le peser directement dans le bol : weightGrams = son poids en grammes, arrondi au multiple de ${WEIGH_STEP_GRAMS} g le plus proche (${WEIGH_MIN_GRAMS} à ${w.max} g). Une étape par ingrédient, intitulée « Peser » suivi du nom exact de l'ingrédient tel qu'il figure dans la liste (ex. « Peser le lait »), avec un texte qui dit quoi verser (ex. « Versez le lait dans le bol. »).
- Liquides compris : convertis les millilitres en grammes avec la masse volumique (g/ml) : ${densities}. Cuillères : c.s. = ${SPOON_ML['c.s.']} ml, c.c. = ${SPOON_ML['c.c.']} ml.
- Garde l'unité habituelle dans la liste des ingrédients (ml pour les liquides) : la conversion ne vaut que pour l'étape de pesée.
- Ne pèse que les quantités d'au moins ${WEIGH_MIN_GRAMS} g : la balance avance de ${WEIGH_STEP_GRAMS} g en ${WEIGH_STEP_GRAMS} g. Pas de pesée pour le reste (beurre en noix, épices, pincées), ni pour ce qui se compte à la pièce (œufs, gousses d'ail) ou ce qui ne va pas dans le bol (panier vapeur, plat, four). Si plusieurs ingrédients entrent en même temps, enchaîne une pesée pour chacun, puis l'étape qui les travaille.
- Si tu modifies une recette existante, ajoute les pesées qui manquent selon ces règles.`
    : `Weighing ingredients (this robot has a built-in scale):
- Before adding an ingredient to the bowl, add a "scale" step to weigh it straight into the bowl: weightGrams = its weight in grams, rounded to the nearest ${WEIGH_STEP_GRAMS} g (${WEIGH_MIN_GRAMS} to ${w.max} g). One step per ingredient, titled "Weigh" followed by the ingredient's exact name as written in the list (e.g. "Weigh the milk"), with a text saying what to pour (e.g. "Pour the milk into the bowl.").
- Liquids included: convert millilitres to grams using the density (g/ml): ${densities}. Spoons: c.s. (tablespoon) = ${SPOON_ML['c.s.']} ml, c.c. (teaspoon) = ${SPOON_ML['c.c.']} ml.
- Keep the usual unit in the ingredient list (ml for liquids): the conversion only applies to the weighing step.
- Only weigh quantities of at least ${WEIGH_MIN_GRAMS} g: the scale moves in ${WEIGH_STEP_GRAMS} g steps. No weighing for anything smaller (knobs of butter, spices, pinches), nor for anything counted by the piece (eggs, garlic cloves) or anything that does not go into the bowl (steamer basket, dish, oven). When several ingredients go in together, add one weighing step for each, then the step that processes them.
- When you change an existing recipe, add any missing weighing steps according to these rules.`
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
