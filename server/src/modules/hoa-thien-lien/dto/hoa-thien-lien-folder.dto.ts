import { IsIn, IsOptional } from 'class-validator';
import { HOA_THIEN_LIEN_FOLDERS, type HoaThienLienFolder } from '@bookorbit/types';

export class HoaThienLienFolderDto {
  @IsOptional()
  @IsIn(HOA_THIEN_LIEN_FOLDERS)
  folder: HoaThienLienFolder = 'hoa-thien-lien';
}
