import { IsOptional, IsString, Length } from 'class-validator';

export class TranslationFileFieldsDto {
  @IsString()
  @Length(2, 35)
  language!: string;

  @IsOptional()
  @IsString()
  @Length(1, 160)
  label?: string;
}
