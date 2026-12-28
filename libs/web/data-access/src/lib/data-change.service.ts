import { Injectable, ResourceRef, Signal, effect, inject, signal, untracked } from '@angular/core';

/** Compte les écritures (opération, compte, valeur, cours) pour que les montants calculés suivent. */
@Injectable({ providedIn: 'root' })
export class DataChangeService {
  private readonly writes = signal(0);
  readonly count: Signal<number> = this.writes.asReadonly();

  notify(): void {
    this.writes.update(count => count + 1);
  }
}

/** Relance la ressource après chaque écriture ; l'ancienne valeur reste affichée pendant ce temps. */
export function reloadOnChange(resource: Pick<ResourceRef<unknown>, 'reload'>): void {
  const changes = inject(DataChangeService).count;
  effect(() => {
    if (changes() > 0) untracked(() => resource.reload());
  });
}
