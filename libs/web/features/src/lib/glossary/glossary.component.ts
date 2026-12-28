import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { GlossaryService } from '@patrimo/data-access';

const ENVELOPE_DEFS = [
  { code:'PEA',       desc:"Plan d'Épargne en Actions",           plaf:'150 000 €',              blocking:'5 ans',              tax:'Exo IR après 5 ans, PS 18,6 %' },
  { code:'PEA-PME',   desc:'PME / ETI européennes',               plaf:'225 000 € (cumul)',       blocking:'5 ans',              tax:'Idem PEA' },
  { code:'CTO',       desc:'Compte-Titres Ordinaire',             plaf:'Aucun',                   blocking:'Aucun',              tax:'PFU 31,4 %' },
  { code:'AV',        desc:'Assurance-Vie',                       plaf:'Aucun',                   blocking:'8 ans favorable',    tax:"Abattement 4 600 €/an après 8 ans" },
  { code:'PER',       desc:"Plan d'Épargne Retraite",             plaf:'Aucun (déductibilité plafonnée)', blocking:'Retraite',  tax:'Versements déductibles' },
  { code:'PEE',       desc:"Plan d'Épargne Entreprise",           plaf:'25 % rev. brut',          blocking:'5 ans',              tax:'Exo IR sur revenus' },
  { code:'Livret A',  desc:'Livret réglementé',                   plaf:'22 950 €',                blocking:'Aucun',              tax:'Exonéré' },
  { code:'LDDS',      desc:'Livret Dév. Durable & Solidaire',     plaf:'12 000 €',                blocking:'Aucun',              tax:'Exonéré' },
  { code:'LEP',       desc:"Livret d'Épargne Populaire",          plaf:'10 000 €',                blocking:'Aucun',              tax:'Exonéré · RFR plafonné' },
];

@Component({
  selector: 'app-glossary',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './glossary.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GlossaryComponent {
  private readonly svc = inject(GlossaryService);
  protected readonly envelopes = ENVELOPE_DEFS;

  protected readonly query          = signal('');
  protected readonly filteredEntries = computed(() => {
    const q = this.query().toLowerCase().trim();
    if (!q) return this.svc.all();
    return this.svc.all().filter(e =>
      e.term.toLowerCase().includes(q) ||
      e.title.toLowerCase().includes(q) ||
      e.body.toLowerCase().includes(q),
    );
  });
}
