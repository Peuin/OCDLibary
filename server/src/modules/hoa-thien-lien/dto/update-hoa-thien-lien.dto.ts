import { Transform } from 'class-transformer';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { HOA_THIEN_LIEN_TEXT_LIMITS, type HoaThienLienDetails } from '@bookorbit/types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimToNull = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export class UpdateHoaThienLienDto implements HoaThienLienDetails {
  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.title)
  title!: string;

  @Transform(trim)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.description)
  description!: string;

  @Transform(trimToNull)
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(HOA_THIEN_LIEN_TEXT_LIMITS.date)
  date!: string | null;
}
