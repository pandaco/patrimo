import { MigrationInterface, QueryRunner } from 'typeorm';

/** Total versé saisi à la main, quand les opérations ne permettent pas de le déduire. */
export class AddEnvelopeDeclaredContributionList1785196800000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE envelopes ADD COLUMN declared_contributions numeric(18,6)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE envelopes DROP COLUMN declared_contributions`);
  }
}
