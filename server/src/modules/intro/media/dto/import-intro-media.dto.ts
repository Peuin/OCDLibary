import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class ImportIntroMediaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  sourceId!: number;
}
