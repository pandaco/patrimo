import { MigrationInterface, QueryRunner } from 'typeorm';

/** Opérations qui reviennent chaque mois : celles que l'utilisateur veut voir préparées, ou non. */
export class AddRegularOperations1785369600000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE user_preferences ADD COLUMN regular_operations jsonb NOT NULL DEFAULT '{}'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE user_preferences DROP COLUMN regular_operations`);
  }
}
