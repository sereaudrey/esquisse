import { bbox, fitSegments, largestFreeRect, uid, unionBox, type Box } from '../drawing/geometry'
import { contentBottom, normalizeElements, tidyLayout } from '../drawing/layout'
import { ICON_NAMES } from '../drawing/icons'
import { PAGE_H, PAGE_W, type Page, type Segment } from '../types'
import type { Settings } from './store'

export class AIError extends Error {}
/** Thrown when a follow-up would have to be shrunk too much to fit on the page. */
export class NoRoomError extends Error {}

const MIN_FOLLOW_W = 600
const MIN_FOLLOW_H = 250
const MIN_FOLLOW_SCALE = 0.72

/** Whether a page still has a free area big enough for a follow-up drawing. */
export function hasRoom(page: Page) {
  const r = largestFreeRect(page.segments.flatMap((s) => s.elements))
  return r.w >= MIN_FOLLOW_W && r.h >= MIN_FOLLOW_H && r.w * r.h >= 600 * 340
}

/** Thrown when the user cancels a request. */
export class CancelledError extends Error {}

type Msg = { role: 'system' | 'user' | 'assistant'; content: string }

async function chat(settings: Settings, messages: Msg[], maxTokens = 6000, signal?: AbortSignal): Promise<string> {
  if (!settings.apiKey) throw new AIError('Ajoute ta clé API dans les réglages (⚙︎) pour poser des questions.')
  const url = settings.baseUrl.replace(/\/+$/, '') + '/chat/completions'
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${settings.apiKey}` },
      body: JSON.stringify({ model: settings.model, messages, temperature: 0.6, max_tokens: maxTokens }),
      signal,
    })
  } catch {
    if (signal?.aborted) throw new CancelledError()
    throw new AIError("Impossible de joindre l'IA. Vérifie ta connexion internet (ou l'adresse de l'API dans les réglages).")
  }
  if (!res.ok) {
    const body = await res.text().catch(() => '')
    if (res.status === 401 || res.status === 403) throw new AIError('Clé API refusée. Vérifie-la dans les réglages.')
    if (res.status === 429) throw new AIError("Trop de demandes ou crédit épuisé chez le fournisseur d'IA. Réessaie dans un moment.")
    if (res.status === 404 || /model/i.test(body)) throw new AIError(`Modèle « ${settings.model} » introuvable. Choisis-en un autre dans les réglages.`)
    throw new AIError(`Erreur de l'IA (${res.status}). ${body.slice(0, 160)}`)
  }
  let data: any
  try {
    data = await res.json()
  } catch {
    if (signal?.aborted) throw new CancelledError()
    throw new AIError("La réponse de l'IA est illisible.")
  }
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) throw new AIError("L'IA a renvoyé une réponse vide.")
  return content
}

export async function listModels(settings: Settings): Promise<string[]> {
  const res = await fetch(settings.baseUrl.replace(/\/+$/, '') + '/models', {
    headers: { Authorization: `Bearer ${settings.apiKey}` },
  })
  if (!res.ok) throw new AIError(`Impossible de lister les modèles (${res.status}).`)
  const data = await res.json()
  return (data?.data ?? []).map((m: any) => m.id).filter(Boolean).sort()
}

export function extractJson(text: string): any {
  let t = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '')
  const start = t.indexOf('{')
  const end = t.lastIndexOf('}')
  if (start < 0 || end < 0) throw new AIError("La réponse de l'IA n'est pas dans le bon format.")
  t = t.slice(start, end + 1)
  try {
    return JSON.parse(t)
  } catch {
    // tolerate trailing commas
    return JSON.parse(t.replace(/,\s*([}\]])/g, '$1'))
  }
}

const DRAWING_GUIDE = `
## Le tableau
Page de ${PAGE_W} × ${PAGE_H} unités, origine en haut à gauche. Garde une marge de 40 autour.

## Éléments disponibles (champ "type")
- {"type":"text","x":..,"y":..,"text":"…","size":"title|large|medium|small","color":"…","align":"left|center","maxWidth":..}
  (x,y = coin haut-gauche ; si align="center", x = centre du texte. Largeur approx = nb de caractères × taille × 0,45 ; tailles : title 76, large 58, medium 46, small 38. Utilise maxWidth pour passer à la ligne.)
- {"type":"note","x":..,"y":..,"w":..,"title":"…","text":"…","color":"…","fill":"…","align":"left|center"}  (ENCADRÉ AVEC TEXTE : sa hauteur s'adapte toute seule au texte. "title" et "text" sont optionnels, "text" = 1 à 2 lignes courtes. À utiliser pour les définitions, les règles, « À retenir », les comparaisons.)
- {"type":"rect","x":..,"y":..,"w":..,"h":..,"color":"…","fill":"…"}   (cadre vide, pour un schéma ; pour du texte encadré, utilise "note")
- {"type":"ellipse","x":..,"y":..,"w":..,"h":..,"color":"…","fill":"…"}  (x,y = coin haut-gauche de la boîte englobante)
- {"type":"arrow","from":[x,y],"to":[x,y],"color":"…","curve":0}   (curve entre -0.5 et 0.5 pour une flèche courbée)
- {"type":"line","from":[x,y],"to":[x,y],"color":"…","dashed":false}
- {"type":"path","points":[[x,y],…],"color":"…","closed":false,"smooth":false,"fill":"…"}  (tracé libre : segments droits, ou courbe lissée si "smooth":true — triangle, pyramide, graphique, courbe, carte simplifiée…)
- {"type":"icon","name":"…","x":..,"y":..,"size":120,"color":"…"}  (x,y = centre ; size 80 à 180)
- {"type":"timeline","x":..,"y":..,"w":..,"color":"…","events":[{"date":"1789","label":"Prise de la Bastille"}]}  (frise horizontale ; y = la ligne ; prévois ~70 au-dessus et ~110 en dessous ; 3 à 6 événements)

Icônes disponibles : ${ICON_NAMES.join(', ')}.
Couleurs : black, blue, red, green, orange, purple, brown, gray, pink, yellow.
`

const TEACHING_RULES = `
## Règles pédagogiques
- Explique en français, de façon claire, simple et vivante, en tutoyant. Adapte le niveau à la question (collège, lycée, études…).
- Découpe l'explication en étapes ("segments"), en général 4 à 9. Chaque segment = 1 à 3 phrases courtes de narration + les éléments dessinés PENDANT qu'on dit ces phrases (1 à 6 éléments).
- La narration est lue à voix haute par une synthèse vocale : pas de markdown, pas d'emoji, pas de symboles bizarres, pas de listes à puces, écris comme on parle. N'écris pas "sur le tableau je dessine…".
- Le dessin sert à MÉMORISER : mots-clés courts (6 mots max par texte, jamais de longues phrases), icônes, flèches de cause à conséquence, encadrés pour les idées clés, frise pour la chronologie, schémas.
- Couleurs avec un sens constant : par exemple rouge = important / danger, vert = positif / solution, bleu = définitions, orange = exemples.
- Termine par un segment « À retenir » : un encadré avec 1 à 3 mots-clés ou une petite astuce mnémotechnique.
- Le contenu doit être exact. Si la question est ambiguë, choisis l'interprétation la plus utile pour un élève.

## Règles de mise en page
- Planifie d'abord une GRILLE : titre en haut (y 20 à 110), puis 2 ou 3 colonnes (ex. x 40-520, 560-1040, 1080-1560) et 2 ou 3 rangées. Chaque idée occupe sa propre case, remplie dans l'ordre de l'explication.
- AUCUN chevauchement : laisse au moins 40 unités entre deux éléments. Calcule la largeur de chaque texte (caractères × taille × 0,45) et sa hauteur (lignes × taille × 1,12) ; donne un "maxWidth" égal à la largeur de sa case.
- Ne mets jamais un "text" par-dessus un "rect" : pour du texte encadré, utilise "note".
- Une icône illustre UNE idée précise et se place juste à gauche du mot-clé qu'elle illustre (icône size ~90, texte qui commence 70 unités après son centre, aligné verticalement). Pas d'icônes décoratives isolées ni alignées sans texte.
- Les flèches relient deux éléments (de bord à bord) sans les traverser.
- Préfère peu d'éléments bien espacés : 12 à 25 au total. Garde de l'espace vide : n'occupe pas plus des 3/4 de la page, pour laisser une zone libre (de préférence une bande en bas) aux questions de suivi.
`

const FORMAT_NEW = `
## Format de réponse
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour :
{"subject":"Sujet général en 1 à 4 mots","title":"Titre court de cette page","segments":[{"narration":"…","elements":[…]}]}
Le premier segment dessine le titre de la page en haut (size "title", align "center", x=800, y=30).
`

function regionText(r: Box) {
  return `x de ${Math.round(r.x)} à ${Math.round(r.x + r.w)}, y de ${Math.round(r.y)} à ${Math.round(r.y + r.h)} (largeur ${Math.round(r.w)}, hauteur ${Math.round(r.h)})`
}

export type LessonContext =
  | { kind: 'new_subject' }
  | { kind: 'new_page'; subjectTitle: string; previousPages: Page[] }
  | { kind: 'same_page'; subjectTitle: string; page: Page }

export type Lesson = { subject?: string; title: string; segments: Segment[] }

const pageSummary = (p: Page, max = 1800) => {
  const t = p.segments.map((s) => s.narration).join(' ')
  return t.length > max ? t.slice(0, max) + '…' : t
}

export async function generateLesson(settings: Settings, question: string, ctx: LessonContext, signal?: AbortSignal): Promise<Lesson> {
  let region: Box = { x: 40, y: 30, w: PAGE_W - 80, h: PAGE_H - 60 }
  let system = `Tu es Esquisse, un professeur bienveillant qui explique en dessinant sur un tableau blanc, pendant qu'une voix lit ton explication.\n${DRAWING_GUIDE}\n${TEACHING_RULES}`
  let user = ''

  if (ctx.kind === 'new_subject') {
    system += FORMAT_NEW
    user = `Question de l'élève : « ${question} »`
  } else if (ctx.kind === 'new_page') {
    system += FORMAT_NEW
    const prev = ctx.previousPages.map((p) => `- « ${p.title} » : ${pageSummary(p, 500)}`).join('\n')
    user = `Sujet en cours : « ${ctx.subjectTitle} ». Pages déjà expliquées :\n${prev}\n\nNouvelle question de l'élève (nouvelle page, appuie-toi sur ce qui a déjà été vu si utile) : « ${question} »`
  } else {
    const all = ctx.page.segments.flatMap((s) => s.elements)
    region = largestFreeRect(all)
    system += `
## Format de réponse
C'est une question de suivi : tu COMPLÈTES une page déjà dessinée. Dessine UNIQUEMENT dans la zone libre : ${regionText(region)}.
Sois plus bref que pour une page entière (2 à 5 segments, 4 à 10 éléments, petit sous-titre "medium" en haut de la zone). Garde des tailles de texte normales (medium/small) et mets moins de choses plutôt que de les rapetisser. Pas de nouveau titre de page.
Réponds UNIQUEMENT avec un objet JSON valide : {"title":"Sous-titre court","segments":[{"narration":"…","elements":[…]}]}`
    user = `Page « ${ctx.page.title} » (sujet « ${ctx.subjectTitle} »). Ce qui a déjà été expliqué : ${pageSummary(ctx.page)}\n\nQuestion de suivi de l'élève : « ${question} »`
  }

  const messages: Msg[] = [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ]
  let raw: any
  let lastErr: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      raw = extractJson(await chat(settings, messages, 6000, signal))
      if (Array.isArray(raw?.segments) && raw.segments.length) break
      throw new AIError("La réponse de l'IA ne contient pas d'explication.")
    } catch (e) {
      lastErr = e
      raw = null
      if (e instanceof CancelledError || signal?.aborted) throw new CancelledError()
      if (e instanceof AIError && /clé|joindre|Modèle|crédit/i.test(e.message)) throw e
    }
  }
  if (!raw) throw lastErr instanceof AIError ? lastErr : new AIError("La réponse de l'IA était illisible. Réessaie.")

  let segments: Segment[] = raw.segments
    .map((s: any) => ({
      id: uid('s'),
      narration: String(s?.narration ?? '').trim(),
      elements: (Array.isArray(s?.elements) ? s.elements : []).flatMap(normalizeElements),
    }))
    .filter((s: Segment) => s.narration || s.elements.length)
  if (!segments.length) throw new AIError("L'IA n'a rien renvoyé d'exploitable. Réessaie.")

  if (ctx.kind === 'same_page') {
    const existing = ctx.page.segments.flatMap((s) => s.elements)
    const box = unionBox(segments.flatMap((s) => s.elements).map(bbox))
    if (box && Math.min(region.w / box.w, region.h / box.h) < MIN_FOLLOW_SCALE) throw new NoRoomError()
    segments = tidyLayout(fitSegments(segments, region), existing)
    const bottom = contentBottom(segments.flatMap((s) => s.elements))
    if (bottom > PAGE_H - 20) segments = fitSegments(segments, { x: region.x, y: region.y, w: region.w, h: PAGE_H - 20 - region.y })
  } else {
    segments = fitSegments(tidyLayout(segments), region)
  }
  segments[0].question = question
  return {
    subject: typeof raw.subject === 'string' ? raw.subject.trim() : undefined,
    title: String(raw.title ?? question).trim().slice(0, 80),
    segments,
  }
}

export type FollowUpChoice = 'same_page' | 'new_page' | 'new_subject'

export async function suggestPlacement(
  settings: Settings,
  question: string,
  subjectTitle: string,
  page: Page,
  otherPages: string[],
  signal?: AbortSignal,
): Promise<{ choice: FollowUpChoice; reason: string }> {
  const free = largestFreeRect(page.segments.flatMap((s) => s.elements))
  const freePct = Math.round(((free.w * free.h) / (PAGE_W * PAGE_H)) * 100)
  const system = `Tu aides une app de tableau blanc éducatif à ranger une nouvelle question. Une page = un seul concept.
Choix possibles :
- "same_page" : la question approfondit ou précise le concept de la page actuelle (et il reste de la place : au moins ~15 % libre).
- "new_page" : un autre concept du même sujet (ex : sujet "Anglais", page "Présent simple", question "et le futur ?").
- "new_subject" : sans rapport avec le sujet.
Réponds UNIQUEMENT en JSON : {"choice":"same_page|new_page|new_subject","reason":"une phrase courte et amicale, en tutoyant, qui explique ta suggestion"}`
  const user = `Sujet : « ${subjectTitle} ». Autres pages : ${otherPages.map((t) => `« ${t} »`).join(', ') || 'aucune'}.
Page actuelle : « ${page.title} » — ${pageSummary(page, 700)}
Place libre sur la page : ${freePct} %.
Nouvelle question : « ${question} »`
  const raw = extractJson(
    await chat(
      settings,
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      300,
      signal,
    ),
  )
  const choice: FollowUpChoice = ['same_page', 'new_page', 'new_subject'].includes(raw?.choice) ? raw.choice : 'new_page'
  if (choice === 'same_page' && !hasRoom(page))
    return { choice: 'new_page', reason: 'Ce dessin est presque plein : je te propose de continuer sur une nouvelle page pour que ce soit bien lisible.' }
  return { choice, reason: String(raw?.reason ?? '') }
}
