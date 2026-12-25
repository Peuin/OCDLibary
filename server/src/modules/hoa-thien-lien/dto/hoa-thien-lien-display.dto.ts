import { IsIn } from 'class-validator';
import { HOA_THIEN_LIEN_EFFECTS, HOA_THIEN_LIEN_INTERVALS, type HoaThienLienDisplay } from '@bookorbit/types';

export class HoaThienLienDisplayDto implements HoaThienLienDisplay {
  @IsIn(HOA_THIEN_LIEN_EFFECTS)
  effect!: HoaThienLienDisplay['effect'];

  @IsIn(HOA_THIEN_LIEN_INTERVALS)
  intervalSeconds!: HoaThienLienDisplay['intervalSeconds'];
}
