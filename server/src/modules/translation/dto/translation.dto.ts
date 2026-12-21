import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PartialType } from '@nestjs/swagger';

export const codes = ['vi', 'en', 'fr', 'de', 'es', 'it', 'pt', 'ru', 'ja', 'ko', 'zh', 'ar', 'hi', 'id', 'th', 'nl', 'pl', 'uk'];
const names = new Intl.DisplayNames(['en'], { type: 'language' });
export const languages = codes.map((code) => ({ code, name: names.of(code) ?? code }));
const Optional = () => ValidateIf((_o, v) => v !== undefined);
export class TargetDto {
  @IsIn(codes) targetLang!: string;
}
export class PreferencesDto extends PartialType(TargetDto, { skipNullProperties: false }) {
  @Optional() @IsIn(['split', 'tabs', 'interleaved']) layout?: string;
  @Optional() @IsBoolean() syncScroll?: boolean;
}
class SegmentDto {
  @IsString() @Length(1, 128) id!: string;
  @IsString() @Length(1, 4000) @Matches(/\S/) text!: string;
}
export class BatchDto extends TargetDto {
  @IsInt() @Min(1) bookFileId!: number;
  @Optional() @IsIn(codes) sourceLang?: string;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(80) @ValidateNested({ each: true }) @Type(() => SegmentDto) segments!: SegmentDto[];
}
export const providerTypes = ['openai-compatible', 'libretranslate'] as const;
export class ProviderDto {
  @IsString() @Length(1, 100) name!: string;
  @Optional() @IsIn(providerTypes) type?: (typeof providerTypes)[number];
  @IsUrl({ protocols: ['https', 'http'], require_protocol: true, require_tld: false, disallow_auth: true }) @MaxLength(500) baseUrl!: string;
  @Optional() @IsString() @MaxLength(500) apiKey?: string;
  @ValidateIf((o: ProviderDto) => o.type !== 'libretranslate') @IsString() @Length(1, 200) model?: string;
  @Optional() @IsBoolean() isDefault?: boolean;
  @Optional() @IsInt() @Min(1) @Max(8) maxConcurrency?: number;
  @Optional() @IsInt() @Min(0) @Max(60000) minDelayMs?: number;
}
export class UpdateProviderDto extends PartialType(ProviderDto, { skipNullProperties: false }) {}
