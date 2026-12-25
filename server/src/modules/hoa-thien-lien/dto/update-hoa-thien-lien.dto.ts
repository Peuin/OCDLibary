import { Transform } from 'class-transformer';
import { IsString, MaxLength } from 'class-validator';
import { HOA_THIEN_LIEN_TEXT_LIMITS, type HoaThienLienDetails } from '@bookorbit/types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class UpdateHoaThienLienDto implements HoaThienLienDetails {
  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.name)
  name!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.years)
  years!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.feastDay)
  feastDay!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.biography)
  biography!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.quoteTitle)
  quoteTitle!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.quote)
  quote!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.quoteSource)
  quoteSource!: string;
}
