import { MigrationInterface, QueryRunner } from 'typeorm';

/** Prix d'achat des parts d'un plan, repris du gestionnaire à une date. */
export class AddFiscalBasis1798678800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE envelopes ADD COLUMN fiscal_basis numeric(18,6), ADD COLUMN fiscal_basis_date date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE envelopes DROP COLUMN fiscal_basis, DROP COLUMN fiscal_basis_date`);
  }
}
