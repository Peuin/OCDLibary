import { Module } from '@nestjs/common';

import { AppSettingsModule } from '../app-settings/app-settings.module';
import { HoaThienLienStorageService } from './hoa-thien-lien-storage.service';
import { HoaThienLienController } from './hoa-thien-lien.controller';
import { HoaThienLienRepository } from './hoa-thien-lien.repository';
import { HoaThienLienService } from './hoa-thien-lien.service';

@Module({
  imports: [AppSettingsModule],
  controllers: [HoaThienLienController],
  providers: [HoaThienLienService, HoaThienLienRepository, HoaThienLienStorageService],
})
export class HoaThienLienModule {}
