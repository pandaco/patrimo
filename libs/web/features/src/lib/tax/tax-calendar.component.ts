import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { EnvelopeTax, envelopeTax, formatDate, taxReminders } from './envelope-tax';

interface EnvelopeLike { id: string; label: string; broker: string; glyph: string; openedAt: string }

/** Une carte par enveloppe fiscale : ouverture, cap à venir, règle de retrait. */
@Component({
  selector: 'app-tax-calendar',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './tax-calendar.component.html',
  styleUrl: './tax-calendar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TaxCalendarComponent {
  readonly envelopes = input.required<EnvelopeLike[]>();
  /** Lien vers la page de l'enveloppe — inutile quand on y est déjà. */
  readonly linked = input(true);

  protected readonly cards = computed(() =>
    this.envelopes()
      .map(envelope => envelopeTax(envelope))
      .filter((card): card is EnvelopeTax => card !== null),
  );
  protected readonly reminders = computed(() => taxReminders(this.envelopes()));
  protected readonly formatDate = formatDate;
}
