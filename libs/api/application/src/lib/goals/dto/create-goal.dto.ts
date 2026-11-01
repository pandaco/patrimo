import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

export class CreateGoalDtoBody {
  @IsString()
  @Length(1, 128)
  name!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  targetAmount!: number;

  /** ISO date YYYY-MM-DD; omitted or null for an open-ended goal. */
  @IsOptional()
  @IsDateString({ strict: true })
  targetDate?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  envelopeIds?: string[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  monthlyContribution?: number;
}
