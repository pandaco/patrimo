import { ChangeDetectionStrategy, Component } from '@angular/core';

/** Seulement les mots visibles dans l'application, expliqués en une phrase. */
const WORDS = [
  { word: 'Plus-value', meaning: 'Ce que tes placements ont rapporté sur la période choisie, intérêts et dividendes compris. Tes versements n’en font jamais partie. S’ils ont perdu, c’est une moins-value.' },
  { word: 'Pourcentage de plus-value', meaning: 'La plus-value divisée par l’argent placé en moyenne sur la période. L’argent arrivé récemment compte peu : il n’a pas encore eu le temps de travailler.' },
  { word: 'Prix d’achat moyen', meaning: 'Le prix payé en moyenne pour une part, frais compris, quand tu as acheté en plusieurs fois.' },
  { word: 'Frais des fonds', meaning: 'Ce que le gérant prélève chaque année, en %. C’est déjà déduit du cours : tu ne paies rien en plus.' },
  { word: 'Frais de courtage', meaning: 'Ce que ton courtier prend à chaque achat ou vente.' },
  { word: 'Indice', meaning: 'Un panier de référence. Le MSCI World suit environ 1 300 grandes entreprises de pays développés.' },
  { word: 'Espèces', meaning: 'L’argent présent sur un compte et pas encore investi.' },
  { word: 'Fonds euros', meaning: 'Le placement sans risque de l’assurance vie. Il ne gagne qu’une fois par an, quand les intérêts sont versés.' },
  { word: 'Private equity', meaning: 'Des entreprises non cotées. L’argent est bloqué plusieurs années et la valeur se saisit à la main.' },
  { word: 'Plafond', meaning: 'Le maximum que tu peux verser sur un compte. La plus-value peut le dépasser.' },
  { word: 'Part de plus-value', meaning: 'Ce que la plus-value pèse dans un compte. Un retrait en contient la même part, et l’impôt ne porte que sur elle.' },
  { word: 'Abattement', meaning: 'La plus-value que l’impôt sur le revenu ignore chaque année sur une assurance vie de plus de 8 ans : 4 600 €, ou 9 200 € pour un couple.' },
  { word: 'Après impôt', meaning: 'Ce qui te resterait si tu retirais tout aujourd’hui. C’est une estimation.' },
] as const;

const HOW = [
  { question: 'Je viens d’acheter un fonds', answer: 'Bouton « Ajouter », puis « J’ai acheté ». Le prix et les frais sont proposés.' },
  { question: 'J’ai versé de l’argent', answer: 'Bouton « Ajouter », puis « J’ai versé ou retiré ». Il peut venir de ta banque ou d’un autre de tes comptes.' },
  { question: 'J’achète la même chose tous les mois', answer: 'Au bout de trois mois, « À faire » te propose de la préparer. Ensuite, tu n’as plus qu’à confirmer.' },
  { question: 'Mon assurance vie a reçu ses intérêts', answer: 'Bouton « Ajouter », puis « Mettre à jour une valeur ». La hausse est comptée dans ta plus-value.' },
  { question: 'Combien je reçois si je retire ?', answer: 'Page Retirer : le montant après impôt, et le calcul ligne par ligne.' },
  { question: 'Je veux corriger une erreur', answer: 'Page Opérations : chaque ligne se modifie ou se supprime.' },
] as const;

@Component({
  selector: 'app-help',
  standalone: true,
  template: `
    <div class="page" data-testid="help-page">
      <h1 class="page-title">Aide</h1>
      <section class="card">
        <h2>Comment faire ?</h2>
        <dl>@for (item of how; track item.question) { <div><dt>{{ item.question }}</dt><dd>{{ item.answer }}</dd></div> }</dl>
      </section>
      <section class="card">
        <h2>Les mots de Patrimo</h2>
        <dl>@for (item of words; track item.word) { <div><dt>{{ item.word }}</dt><dd>{{ item.meaning }}</dd></div> }</dl>
      </section>
    </div>
  `,
  styles: `
    .page { display: grid; gap: 16px; max-width: 860px; }
    h2 { margin: 0 0 6px; font-size: 17px; font-weight: 600; letter-spacing: -0.02em; }
    dl { margin: 0; }
    dl > div { display: grid; grid-template-columns: 220px minmax(0, 1fr); gap: 4px 20px; padding: 12px 0; border-top: 1px solid var(--rule-soft); }
    dt { font-weight: 600; }
    dd { margin: 0; color: var(--ink-2); }
    @media (max-width: 600px) { dl > div { grid-template-columns: 1fr; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpComponent {
  protected readonly words = WORDS;
  protected readonly how = HOW;
}
