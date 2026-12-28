import { IsDateString } from 'class-validator';

export class PriceEtfQueryDto {
  @IsDateString({ strict: true })
  date!: string;
}
