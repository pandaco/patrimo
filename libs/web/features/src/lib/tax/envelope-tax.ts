/**
 * Calendrier fiscal d'une enveloppe (droit français, résident fiscal).
 *
 * Source : impots.gouv.fr « L'assurance-vie et le PEA ». Depuis le 1er janvier
 * 2026, les prélèvements sociaux sont de 18,6 % sur le PEA et le compte-titres ;
 * l'assurance vie reste à 17,2 %. Information générale, pas un conseil.
 */

export const INCOME_TAX_RATE = 12.8;
const SOCIAL_RATE_2026 = 18.6;
const SOCIAL_RATE_BEFORE = 17.2;
const DAY_MS = 86_400_000;
/** En deçà, l'échéance est signalée comme proche. */
const SOON_DAYS = 180;

export function socialRate(glyph: string, year: number): number {
  return glyph !== 'av' && year >= 2026 ? SOCIAL_RATE_2026 : SOCIAL_RATE_BEFORE;
}

const percent = (rate: number) => `${rate.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`;

export interface TaxMilestone {
  /** Date ISO à laquelle le régime devient favorable. */
  date: string;
  reached: boolean;
  daysLeft: number;
  soon: boolean;
  /** Part du chemin parcourue depuis l'ouverture, de 0 à 100. */
  progress: number;
}

export interface EnvelopeTax {
  id: string;
  label: string;
  broker: string;
  glyph: string;
  openedAt: string;
  milestone: TaxMilestone | null;
  /** « Puis-je retirer, et quand ? » */
  withdrawal: string;
  /** Imposition des gains retirés aujourd'hui. */
  taxation: string;
  /** Plafond de versements ou autre point à retenir. */
  note: string | null;
}

interface EnvelopeLike { id: string; label: string; broker: string; glyph: string; openedAt: string }

function milestoneOf(openedAt: string, years: number, now: Date): TaxMilestone {
  const opened = new Date(openedAt);
  const date = new Date(opened);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  const daysLeft = Math.max(0, Math.ceil((date.getTime() - now.getTime()) / DAY_MS));
  const span = date.getTime() - opened.getTime();
  const progress = Math.min(100, Math.max(0, ((now.getTime() - opened.getTime()) / span) * 100));
  return {
    date: date.toISOString().slice(0, 10),
    reached: daysLeft === 0,
    daysLeft,
    soon: daysLeft > 0 && daysLeft <= SOON_DAYS,
    progress: Math.round(progress),
  };
}

export function envelopeTax(envelope: EnvelopeLike, now = new Date()): EnvelopeTax | null {
  const { id, label, broker, glyph, openedAt } = envelope;
  // Sans date d'ouverture exploitable, aucune échéance ne peut être calculée.
  if (Number.isNaN(new Date(openedAt).getTime())) return null;
  const year = now.getUTCFullYear();
  const social = socialRate(glyph, year);
  const flat = percent(INCOME_TAX_RATE + social);
  const base = { id, label, broker, glyph, openedAt };

  switch (glyph) {
    case 'pea':
    case 'peapme': {
      const milestone = milestoneOf(openedAt, 5, now);
      return {
        ...base,
        milestone,
        withdrawal: milestone.reached
          ? 'Retraits partiels libres, sans fermer le plan ; les versements restent possibles.'
          : 'Avant 5 ans, un retrait ferme le plan (sauf exceptions : licenciement, invalidité, retraite anticipée, création d’entreprise).',
        taxation: milestone.reached
          ? `Plus-value exonérée d’impôt sur le revenu ; prélèvements sociaux ${percent(social)}.`
          : `Plus-value taxée à ${flat} (${percent(INCOME_TAX_RATE)} d’impôt + ${percent(social)} sociaux).`,
        note: glyph === 'pea'
          ? 'Versements plafonnés à 150 000 €.'
          : 'Plafond de 225 000 €, partagé avec le PEA.',
      };
    }
    case 'av': {
      const milestone = milestoneOf(openedAt, 8, now);
      return {
        ...base,
        milestone,
        withdrawal: 'Rachat (retrait) possible à tout moment ; seule la part de plus-value du rachat est imposée.',
        taxation: milestone.reached
          ? `Abattement annuel de 4 600 € de plus-value (9 200 € pour un couple), puis 7,5 % jusqu’à 150 000 € de versements (12,8 % au-delà), plus ${percent(social)} de prélèvements sociaux.`
          : `Plus-value taxée à ${flat} (${percent(INCOME_TAX_RATE)} d’impôt + ${percent(social)} sociaux).`,
        note: 'Succession : 152 500 € exonérés par bénéficiaire pour les versements faits avant 70 ans.',
      };
    }
    case 'cto':
      return {
        ...base,
        milestone: null,
        withdrawal: 'Retrait à tout moment, sans durée minimale.',
        taxation: `Plus-values et dividendes taxés à ${flat} l’année de leur réalisation.`,
        note: 'Aucun plafond. Les moins-values se reportent sur 10 ans.',
      };
    case 'per':
      return {
        ...base,
        milestone: null,
        withdrawal: 'Bloqué jusqu’à la retraite, sauf achat de la résidence principale ou accident de la vie.',
        taxation: 'Imposition à la sortie, selon que les versements ont été déduits ou non.',
        note: null,
      };
    default:
      return null;
  }
}

export interface TaxReminder {
  id: string;
  level: 'info' | 'warn';
  title: string;
  body: string;
}

/** Rappels datés : échéances proches, puis gestes de saison. */
export function taxReminders(envelopes: EnvelopeLike[], now = new Date()): TaxReminder[] {
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const reminders: TaxReminder[] = [];
  const taxes = envelopes.map(e => envelopeTax(e, now)).filter((t): t is EnvelopeTax => t !== null);

  for (const tax of taxes) {
    if (tax.milestone?.soon) {
      reminders.push({
        id: `milestone-${tax.id}`,
        level: 'warn',
        title: `${tax.label} : cap fiscal dans ${tax.milestone.daysLeft} jours`,
        body: `Attends le ${formatDate(tax.milestone.date)} avant de retirer, si tu le peux.`,
      });
    }
  }
  if (month >= 11 && taxes.some(t => t.glyph === 'av' && t.milestone?.reached)) {
    reminders.push({
      id: 'av-allowance',
      level: 'info',
      title: `Assurance vie : abattement ${year}`,
      body: 'L’abattement de 4 600 € ne se reporte pas : un rachat envisagé doit être enregistré avant le 31 décembre.',
    });
  }
  if (month >= 11 && taxes.some(t => t.glyph === 'cto')) {
    reminders.push({
      id: 'cto-losses',
      level: 'info',
      title: `Compte-titres : bilan ${year}`,
      body: 'Une vente à perte avant la fin de l’année compense les plus-values réalisées (tiens compte du délai de règlement).',
    });
  }
  if (month >= 4 && month <= 6 && taxes.some(t => t.glyph === 'cto')) {
    reminders.push({
      id: 'declaration',
      level: 'info',
      title: `Déclaration des revenus ${year - 1}`,
      body: 'Vérifie l’imprimé fiscal du courtier. Un compte tenu à l’étranger se déclare avec le formulaire 3916.',
    });
  }
  return reminders;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
