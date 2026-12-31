export interface Envelope {
  id: string;
  userId: string;
  code: string;
  glyph: string;
  label: string;
  broker: string;
  value: number;
  invested: number;
  cash: number;
  openedAt: Date;
  plafond: number | null;
  /** Total versé saisi par l'utilisateur ; absent tant qu'il est déduit des opérations. */
  declaredContributions?: number | null;
  /** Plan d'épargne salariale : prix d'achat des parts repris du gestionnaire, et sa date. */
  fiscalBasis?: number | null;
  fiscalBasisDate?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type EnvelopeSeed = Omit<Envelope, 'id' | 'createdAt' | 'updatedAt'>;
