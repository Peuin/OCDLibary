import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { createReadStream } from 'fs';
import { MAX_HOA_THIEN_LIEN_IMAGE_BYTES, Permission } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { MultipartRequest } from '../../common/types/multipart-request';
import type { RequestUser } from '../../common/types/request-user';
import { HoaThienLienDisplayDto } from './dto/hoa-thien-lien-display.dto';
import { HoaThienLienFolderDto } from './dto/hoa-thien-lien-folder.dto';
import { ListHoaThienLienDto } from './dto/list-hoa-thien-lien.dto';
import { RandomHoaThienLienDto } from './dto/random-hoa-thien-lien.dto';
import { UpdateHoaThienLienDto } from './dto/update-hoa-thien-lien.dto';
import { type HoaThienLienFile, HoaThienLienService } from './hoa-thien-lien.service';

const CANNOT_MANAGE = 'Demo-restricted account cannot manage images';

@Controller('hoa-thien-lien')
export class HoaThienLienController {
  constructor(private readonly service: HoaThienLienService) {}

  @Get()
  list(@Query() query: ListHoaThienLienDto) {
    return this.service.list(query);
  }

  @Get('random')
  pickRandom(@Query() query: RandomHoaThienLienDto) {
    return this.service.pickRandom(query);
  }

  @Get('display')
  getDisplay() {
    return this.service.getDisplay();
  }

  @Put('display')
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  saveDisplay(@Body() dto: HoaThienLienDisplayDto) {
    return this.service.saveDisplay(dto);
  }

  @Post('upload')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  async upload(@CurrentUser() user: RequestUser, @Query() { folder }: HoaThienLienFolderDto, @Req() req: MultipartRequest) {
    const { bytes, filename } = await this.readUpload(req);
    return this.service.upload(user, folder, bytes, filename);
  }

  @Patch(':id')
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  updateDetails(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateHoaThienLienDto) {
    return this.service.updateDetails(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  async remove(@Param('id', ParseIntPipe) id: number, @CurrentUser() user: RequestUser) {
    await this.service.remove(user, id);
  }

  @Get(':id/file')
  async serveFile(@Param('id', ParseIntPipe) id: number, @Res() reply: FastifyReply, @Headers('if-none-match') ifNoneMatch?: string) {
    this.send(reply, await this.service.getOriginal(id), ifNoneMatch);
  }

  @Get(':id/thumbnail')
  async serveThumbnail(@Param('id', ParseIntPipe) id: number, @Res() reply: FastifyReply, @Headers('if-none-match') ifNoneMatch?: string) {
    this.send(reply, await this.service.getThumbnail(id), ifNoneMatch);
  }

  private send(reply: FastifyReply, file: HoaThienLienFile, ifNoneMatch?: string): void {
    if (ifNoneMatch === file.etag) {
      reply.status(304).send();
      return;
    }
    reply.header('Cache-Control', 'private, no-cache');
    reply.header('ETag', file.etag);
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.type(file.mimeType);
    reply.send(createReadStream(file.path));
  }

  private async readUpload(req: MultipartRequest): Promise<{ bytes: Buffer; filename: string }> {
    try {
      const data = await req.file({ limits: { fileSize: MAX_HOA_THIEN_LIEN_IMAGE_BYTES } });
      if (!data) throw new BadRequestException('No file provided');
      return { bytes: await data.toBuffer(), filename: data.filename };
    } catch (error) {
      if ((error as { code?: unknown }).code === 'FST_REQ_FILE_TOO_LARGE') {
        throw new BadRequestException('Image exceeds 20 MB limit');
      }
      throw error;
    }
  }
}
