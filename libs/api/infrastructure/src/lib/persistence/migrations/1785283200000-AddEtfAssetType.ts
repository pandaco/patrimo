import { MigrationInterface, QueryRunner } from 'typeorm';

/** Type d'actif choisi par l'utilisateur ; vide tant qu'il est déduit du support. */
export class AddEtfAssetType1785283200000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE etfs ADD COLUMN asset_type varchar(24)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE etfs DROP COLUMN asset_type`);
  }
}
