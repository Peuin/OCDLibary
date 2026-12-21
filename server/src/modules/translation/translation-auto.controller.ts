import { Body, Controller, Get, HttpCode, Patch, Post } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { AutoSettingsDto } from './dto/auto-settings.dto';
import { TranslationAutoService } from './translation-auto.service';

@Controller('admin/translation/auto-settings')
@RequirePermission(Permission.ManageAppSettings)
export class TranslationAutoController {
  constructor(private readonly auto: TranslationAutoService) {}
  @Get() get() {
    return this.auto.get();
  }
  @Patch() update(@Body() dto: AutoSettingsDto) {
    return this.auto.update(dto);
  }
  @Get('backfill/estimate') estimateBackfill() {
    return this.auto.estimateBackfill();
  }
  @Post('backfill') @HttpCode(200) backfill() {
    return this.auto.backfill();
  }
}
