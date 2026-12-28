/** Un calcul à montrer ligne par ligne, avec les vrais montants, déjà écrits. */
export interface CalculationStep {
  label: string;
  detail?: string;
  amount: string;
  /** `sum` : un résultat intermédiaire. `total` : la réponse. */
  kind?: 'sum' | 'total';
}

export interface CalculationBlock {
  title?: string;
  steps: CalculationStep[];
}

export interface Calculation {
  title: string;
  /** Ce dont on parle : le compte, la période. */
  subtitle?: string;
  blocks: CalculationBlock[];
  note?: string;
}

/** « + 12,00 € » ou « − 12,00 € » : le signe se lit comme une opération. Zéro n'en a pas. */
export function withSign(amount: number, write: (amount: number) => string): string {
  if (Math.abs(amount) < 0.005) return write(0);
  return `${amount < 0 ? '−' : '+'} ${write(Math.abs(amount))}`;
}
