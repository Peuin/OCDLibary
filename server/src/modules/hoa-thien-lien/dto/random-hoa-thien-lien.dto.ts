import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

export class RandomHoaThienLienDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  excludeId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  excludePictureId?: number;
}
