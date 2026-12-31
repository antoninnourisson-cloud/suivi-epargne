// « Partager mon année » : les lignes de l'image, sans aucun montant. Chaque ligne se décoche ; le
// taux d'épargne est décoché au départ, il en dit long. Rien sur les parents, les dons, les comptes.
import { must } from './must';
import type { YearInReview } from './yearReview';

export interface ShareLine {
  id: string;
  big: string;
  small: string;
  on: boolean;
}

const MONTHS = [
  'Janvier',
  'Février',
  'Mars',
  'Avril',
  'Mai',
  'Juin',
  'Juillet',
  'Août',
  'Septembre',
  'Octobre',
  'Novembre',
  'Décembre',
];

/** Titre d'un jalon sans son montant (« 25 000 € d'épargne » → « nouveau palier d'épargne »). */
const milestoneText = (id: string): string | null => {
  if (id.startsWith('savings-')) return "un nouveau palier d'épargne";
  if (id === 'good-month-1') return 'mon premier bon mois';
  const streak = /^streak-(\d+)$/.exec(id);
  return streak ? `${streak[1]} bons mois d'affilée` : null;
};

export const shareLines = (story: Pick<YearInReview, 'facts'>): ShareLine[] => {
  const f = story.facts;
  if (!f) return [];
  const lines: ShareLine[] = [];
  if (f.good)
    lines.push({
      id: 'good',
      big: `${f.good} ${f.good > 1 ? 'bons mois' : 'bon mois'}`,
      small: `sur ${f.counted} mois d'épargne`,
      on: true,
    });
  if (f.bestStreak && f.bestStreak >= 2)
    lines.push({ id: 'streak', big: `${f.bestStreak} d'affilée`, small: 'ma plus belle série de bons mois', on: true });
  if (f.bestMonth !== undefined)
    lines.push({ id: 'best', big: must(MONTHS[f.bestMonth], 'le nom du mois'), small: 'mon mois record', on: true });
  const reached = [...new Set((f.milestones ?? []).map(milestoneText).filter((t): t is string => !!t))];
  if (reached.length > 0)
    lines.push({
      id: 'milestones',
      big: `${reached.length} ${reached.length > 1 ? 'jalons' : 'jalon'}`,
      small: reached.join(' · '),
      on: true,
    });
  if (f.rate) lines.push({ id: 'rate', big: `${f.rate} %`, small: 'de ma paie mise de côté', on: false });
  return lines;
};

export const CARD_WIDTH = 1080,
  CARD_HEIGHT = 1350;

/** Coupe un texte en lignes qui tiennent dans `width`, deux au plus (la dernière finit par « … »). */
export const wrapText = (text: string, width: number, measure: (s: string) => number, max = 2): string[] => {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= width || !line) {
      line = next;
      continue;
    }
    out.push(line);
    line = word;
  }
  out.push(line);
  if (out.length <= max) return out;
  const kept = out.slice(0, max);
  let tail = must(kept[max - 1], 'la dernière ligne gardée');
  while (measure(`${tail}…`) > width && tail.includes(' ')) tail = tail.replace(/ [^ ]*$/, '');
  kept[max - 1] = `${tail}…`;
  return kept;
};

/** Dessine l'image. `false` si l'appareil ne sait pas dessiner (rien à partager). */
export const drawYearCard = (
  canvas: HTMLCanvasElement,
  year: number,
  complete: boolean,
  lines: ShareLine[],
): boolean => {
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const g = canvas.getContext('2d');
  if (!g) return false;
  const font = (size: number, weight = 400) => {
    g.font = `${weight} ${size}px "Google Sans Flex", system-ui, sans-serif`;
  };
  g.fillStyle = '#14532d';
  g.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  // La pousse du logo, en grand, coupée par le bord droit.
  g.save();
  g.translate(560, 60);
  g.scale(1.35, 1.35);
  g.globalAlpha = 0.22;
  g.strokeStyle = '#fef3c7';
  g.lineWidth = 22;
  g.lineCap = 'round';
  g.stroke(new Path2D('M256 292V214'));
  g.fillStyle = '#fbbf24';
  g.fill(new Path2D('M256 208C256 150 300 116 366 116C366 178 322 208 256 208Z'));
  g.fill(new Path2D('M188 348a68 68 0 1 0 136 0a68 68 0 1 0 -136 0Z'));
  g.fillStyle = '#fef3c7';
  g.fill(new Path2D('M256 238C256 186 216 156 156 156C156 212 196 238 256 238Z'));
  g.restore();

  g.textBaseline = 'alphabetic';
  g.fillStyle = '#fbbf24';
  font(44, 600);
  g.fillText(complete ? 'Mon année' : 'Mon année, à ce jour', 90, 170);
  g.fillStyle = '#ffffff';
  font(150, 700);
  g.fillText(String(year), 82, 310);
  let y = 460;
  for (const l of lines) {
    g.fillStyle = '#ffffff';
    font(68, 600);
    g.fillText(l.big, 90, y);
    g.fillStyle = '#dcfce7';
    font(38);
    const small = wrapText(l.small, CARD_WIDTH - 180, s => g.measureText(s).width);
    small.forEach((s, i) => g.fillText(s, 90, y + 54 + i * 46));
    y += 122 + small.length * 46;
  }
  g.fillStyle = '#fef3c7';
  font(34);
  g.fillText('Suivi avec Pécule · pecule-app.com', 90, CARD_HEIGHT - 80);
  return true;
};
