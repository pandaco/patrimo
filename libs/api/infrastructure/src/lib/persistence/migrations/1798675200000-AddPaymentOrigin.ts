import { MigrationInterface, QueryRunner } from 'typeorm';

/** Épargne salariale : d'où vient un versement, et à partir de quand il est disponible. */
export class AddPaymentOrigin1798675200000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE transactions ADD COLUMN origin varchar(24), ADD COLUMN available_on date`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE transactions DROP COLUMN origin, DROP COLUMN available_on`);
  }
}
