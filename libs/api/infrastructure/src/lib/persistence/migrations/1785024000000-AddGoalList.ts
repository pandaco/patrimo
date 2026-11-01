import { MigrationInterface, QueryRunner } from "typeorm";

export class AddGoalList1785024000000 implements MigrationInterface {
    name = 'AddGoalList1785024000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "goals" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "name" varchar(128) NOT NULL, "target_amount" numeric(18,2) NOT NULL, "target_date" date, "envelope_ids" jsonb NOT NULL DEFAULT '[]', "monthly_contribution" numeric(18,2) NOT NULL DEFAULT 0, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_goals" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "goals_user_id_idx" ON "goals" ("user_id")`);
        await queryRunner.query(`ALTER TABLE "goals" ADD CONSTRAINT "FK_goals_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "goals" DROP CONSTRAINT "FK_goals_user"`);
        await queryRunner.query(`DROP INDEX "goals_user_id_idx"`);
        await queryRunner.query(`DROP TABLE "goals"`);
    }

}
