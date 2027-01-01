import { IsInt, IsObject, Min } from 'class-validator';

export class IntroWriteDto {
  @IsInt()
  @Min(0)
  revision!: number;

  @IsObject()
  sections!: Record<string, unknown>;
}

export class IntroSectionWriteDto {
  @IsInt()
  @Min(0)
  revision!: number;

  @IsObject()
  value!: Record<string, unknown>;
}

export class IntroCommunityWriteDto {
  @IsInt()
  @Min(0)
  revision!: number;

  @IsObject()
  item!: Record<string, unknown>;
}

export class IntroCommunityPatchDto {
  @IsInt()
  @Min(0)
  revision!: number;

  @IsObject()
  changes!: Record<string, unknown>;
}
