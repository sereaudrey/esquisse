import { uid } from '../drawing/geometry'
import { normalizeElements } from '../drawing/layout'
import type { DrawEl, Subject } from '../types'

// A built-in example lesson, so the app can be tried without an API key.
const RAW = [
  {
    narration:
      "Aujourd'hui, on va comprendre la Révolution française : le moment où la France passe d'un roi tout-puissant à un pays où le peuple a son mot à dire.",
    elements: [{ type: 'text', x: 800, y: 24, text: 'La Révolution française', size: 'title', align: 'center', color: 'black' }],
  },
  {
    narration:
      'Avant 1789, la France est une monarchie absolue : le roi Louis seize décide de tout. La société est divisée en trois ordres : le clergé, la noblesse, et le tiers état, qui représente presque tout le monde.',
    elements: [
      { type: 'text', x: 60, y: 125, text: 'Avant 1789', size: 'large', color: 'blue' },
      { type: 'icon', name: 'crown', x: 140, y: 265, size: 110, color: 'orange' },
      { type: 'text', x: 60, y: 335, text: 'Louis XVI = monarchie absolue', size: 'small', maxWidth: 290, color: 'black' },
      { type: 'path', points: [[370, 430], [540, 140], [710, 430]], closed: true, color: 'black', fill: 'yellow' },
      { type: 'line', from: [483, 237], to: [597, 237], color: 'black' },
      { type: 'line', from: [427, 333], to: [653, 333], color: 'black' },
      { type: 'text', x: 600, y: 150, text: 'Clergé', size: 'small', color: 'purple' },
      { type: 'text', x: 650, y: 245, text: 'Noblesse', size: 'small', color: 'purple' },
      { type: 'text', x: 705, y: 355, text: 'Tiers état (98 %)', size: 'small', color: 'red', bold: true },
    ],
  },
  {
    narration:
      "Pourquoi ça explose ? Le pays est ruiné, le pain coûte très cher, et le tiers état paie presque tous les impôts. En plus, les philosophes des Lumières font réfléchir : pourquoi un seul homme aurait-il tous les pouvoirs ?",
    elements: [
      { type: 'text', x: 1030, y: 125, text: 'Les causes', size: 'large', color: 'red' },
      { type: 'icon', name: 'coin', x: 1060, y: 250, size: 76, color: 'orange' },
      { type: 'text', x: 1108, y: 218, text: 'caisses vides', size: 'small', maxWidth: 170, color: 'black' },
      { type: 'icon', name: 'bread', x: 1060, y: 370, size: 76, color: 'brown' },
      { type: 'text', x: 1108, y: 338, text: 'pain trop cher', size: 'small', maxWidth: 170, color: 'black' },
      { type: 'icon', name: 'scale', x: 1330, y: 250, size: 76, color: 'purple' },
      { type: 'text', x: 1378, y: 218, text: 'impôts injustes', size: 'small', maxWidth: 190, color: 'black' },
      { type: 'icon', name: 'lightbulb', x: 1330, y: 370, size: 76, color: 'yellow' },
      { type: 'text', x: 1378, y: 350, text: 'Lumières', size: 'small', color: 'black' },
    ],
  },
  {
    narration:
      "Tout s'accélère. En 1789, le peuple prend la Bastille, puis on proclame les droits de l'homme. En 1792, le roi est renversé et la République est proclamée. Louis seize est exécuté en 1793. Et en 1799, Napoléon prend le pouvoir.",
    elements: [
      { type: 'text', x: 60, y: 455, text: 'Les grandes dates', size: 'medium', color: 'blue' },
      {
        type: 'timeline', x: 80, y: 595, w: 1440, color: 'blue',
        events: [
          { date: '1789', label: 'Prise de la Bastille' },
          { date: '1789', label: "Droits de l'homme" },
          { date: '1792', label: 'La République' },
          { date: '1793', label: 'Exécution du roi' },
          { date: '1799', label: 'Napoléon au pouvoir' },
        ],
      },
    ],
  },
  {
    narration:
      "Qu'est-ce qu'il en reste aujourd'hui ? La fin des privilèges, l'égalité de tous devant la loi, et notre devise : liberté, égalité, fraternité.",
    elements: [
      { type: 'text', x: 60, y: 735, text: 'Héritage', size: 'large', color: 'green' },
      { type: 'icon', name: 'flag', x: 115, y: 885, size: 100, color: 'blue' },
      { type: 'text', x: 190, y: 815, text: 'Liberté · Égalité · Fraternité', size: 'medium', color: 'blue' },
      { type: 'text', x: 190, y: 878, text: 'fin des privilèges, égalité devant la loi', size: 'small', maxWidth: 620, color: 'black' },
    ],
  },
  {
    narration:
      "À retenir : en 1789, le peuple renverse l'ordre ancien. Garde en tête une date et deux mots : quatorze juillet, liberté, égalité.",
    elements: [
      { type: 'rect', x: 900, y: 740, w: 640, h: 225, color: 'red', fill: 'yellow' },
      { type: 'text', x: 1220, y: 752, text: 'À retenir', size: 'large', align: 'center', color: 'red' },
      { type: 'text', x: 1220, y: 826, text: '1789 : fin du pouvoir absolu', size: 'medium', align: 'center', color: 'black' },
      { type: 'text', x: 1220, y: 894, text: '14 juillet = fête nationale', size: 'small', align: 'center', color: 'green' },
    ],
  },
]

export function makeDemoSubject(): Subject {
  const now = Date.now()
  return {
    id: uid('sub'),
    title: 'Histoire (exemple)',
    createdAt: now,
    updatedAt: now,
    pages: [
      {
        id: uid('p'),
        title: 'La Révolution française',
        createdAt: now,
        annotations: [],
        segments: RAW.map((s, i) => ({
          id: uid('s'),
          narration: s.narration,
          elements: s.elements.flatMap(normalizeElements) as DrawEl[],
          question: i === 0 ? 'Explique-moi la Révolution française' : undefined,
        })),
      },
    ],
  }
}
