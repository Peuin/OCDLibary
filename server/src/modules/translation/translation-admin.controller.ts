import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { TranslationAdminService } from './translation-admin.service';
import { ProviderDto, UpdateProviderDto } from './dto/translation.dto';
@Controller('admin/translation/providers')
@RequirePermission(Permission.ManageAppSettings)
export class TranslationAdminController {
  constructor(private readonly admin: TranslationAdminService) {}
  @Get() list() {
    return this.admin.list();
  }
  @Post() create(@Body() dto: ProviderDto) {
    return this.admin.create(dto);
  }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateProviderDto) {
    return this.admin.update(id, dto);
  }
  @Delete(':id') @HttpCode(204) remove(@Param('id', ParseIntPipe) id: number) {
    return this.admin.remove(id);
  }
  @Post(':id/test') @HttpCode(200) test(@Param('id', ParseIntPipe) id: number) {
    return this.admin.test(id);
  }
}
