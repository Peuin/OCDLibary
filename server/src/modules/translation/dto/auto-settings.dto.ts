import { IsBoolean, IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';
import { codes } from './translation.dto';

const Optional = () => ValidateIf((_o, v) => v !== undefined);

export class AutoSettingsDto {
  @Optional() @IsBoolean() enabled?: boolean;
  @Optional() @IsIn(codes) targetLang?: string;
  @ValidateIf((_o, v) => v !== undefined && v !== null) @IsInt() @Min(1) runAsUserId?: number | null;
  @Optional() @IsInt() @Min(1) @Max(50) queueLimit?: number;
}
