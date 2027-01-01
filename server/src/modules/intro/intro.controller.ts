import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Patch, Post, Put, Query, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { RouteConfig } from '@nestjs/platform-fastify';
import { Permission } from '@bookorbit/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { IntroService } from './intro.service';
import { IntroCommunityPatchDto, IntroCommunityWriteDto, IntroSectionWriteDto, IntroWriteDto } from './dto/intro-write.dto';
import type { IntroSectionKey } from '@bookorbit/types';

@Controller('intro')
export class IntroController {
  constructor(private readonly service: IntroService) {}

  @Get()
  async read(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'private, no-store');
    return this.service.getReaderSnapshot();
  }
  @Get('communities/:id')
  async community(@Param('id') id: string, @Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'private, no-store');
    return this.service.getCommunity(id);
  }

  @Get('admin')
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  async admin(@Res({ passthrough: true }) reply: FastifyReply) {
    reply.header('Cache-Control', 'private, no-store');
    return this.service.getSnapshot();
  }
  @Put('admin')
  @RouteConfig({ bodyLimit: 2 * 1024 * 1024 })
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  write(@Body() dto: IntroWriteDto, @CurrentUser() user: RequestUser) {
    return this.service.write(dto.revision, dto.sections, user.id, 'all');
  }
  @Put('admin/sections/:key')
  @RouteConfig({ bodyLimit: 2 * 1024 * 1024 })
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  writeSection(@Param('key') key: IntroSectionKey, @Body() dto: IntroSectionWriteDto, @CurrentUser() user: RequestUser) {
    return this.service.writeSection(dto.revision, key, dto.value, user.id);
  }
  @Post('admin/communities')
  @RouteConfig({ bodyLimit: 2 * 1024 * 1024 })
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  addCommunity(@Body() dto: IntroCommunityWriteDto, @CurrentUser() user: RequestUser) {
    return this.service.addCommunity(dto.revision, dto.item, user.id);
  }
  @Patch('admin/communities/:id')
  @RouteConfig({ bodyLimit: 2 * 1024 * 1024 })
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  patchCommunity(@Param('id') id: string, @Body() dto: IntroCommunityPatchDto, @CurrentUser() user: RequestUser) {
    return this.service.patchCommunity(dto.revision, id, dto.changes, user.id);
  }
  @Delete('admin/communities/:id')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, 'Demo-restricted account cannot manage intro')
  deleteCommunity(@Param('id') id: string, @Query('revision', ParseIntPipe) revision: number, @CurrentUser() user: RequestUser) {
    return this.service.deleteCommunity(revision, id, user.id);
  }
}
