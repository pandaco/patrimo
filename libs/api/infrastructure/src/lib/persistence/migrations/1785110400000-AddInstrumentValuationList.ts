import { MigrationInterface, QueryRunner } from "typeorm";

export class AddInstrumentValuationList1785110400000 implements MigrationInterface {
    name = 'AddInstrumentValuationList1785110400000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "instrument_valuations" ("isin" varchar(12) NOT NULL, "date" date NOT NULL, "price" numeric(18,6) NOT NULL, CONSTRAINT "PK_instrument_valuations" PRIMARY KEY ("isin", "date"))`);
        await queryRunner.query(`ALTER TABLE "instrument_valuations" ADD CONSTRAINT "FK_instrument_valuations_etf" FOREIGN KEY ("isin") REFERENCES "etfs"("isin") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "instrument_valuations" DROP CONSTRAINT "FK_instrument_valuations_etf"`);
        await queryRunner.query(`DROP TABLE "instrument_valuations"`);
    }

}
