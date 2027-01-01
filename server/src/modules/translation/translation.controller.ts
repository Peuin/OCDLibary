import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { TranslationService } from './translation.service';
import { BatchDto, PreferencesDto } from './dto/translation.dto';
@Controller('translation')
export class TranslationController {
  constructor(private readonly service: TranslationService) {}
  @Get('status') status() {
    return this.service.status();
  }
  @Get('preferences') preferences(@CurrentUser() user: RequestUser) {
    return this.service.preferences(user.id);
  }
  @Put('preferences') save(@CurrentUser() user: RequestUser, @Body() dto: PreferencesDto) {
    return this.service.save(user.id, dto);
  }
  @Post('batch')
  @HttpCode(200)
  @RequirePermission(Permission.ReaderAiTranslate)
  batch(@CurrentUser() user: RequestUser, @Body() dto: BatchDto) {
    return this.service.translateBatch(user, dto);
  }
  @Post('batch/reuse')
  @HttpCode(200)
  reuse(@CurrentUser() user: RequestUser, @Body() dto: BatchDto) {
    return this.service.reuseBatch(user, dto);
  }
}
