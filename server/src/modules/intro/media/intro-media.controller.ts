import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  PayloadTooLargeException,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Permission } from '@bookorbit/types';

import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ForbidPermission } from '../../../common/decorators/forbid-permission.decorator';
import { RequirePermission } from '../../../common/decorators/require-permission.decorator';
import type { MultipartRequest } from '../../../common/types/multipart-request';
import type { RequestUser } from '../../../common/types/request-user';
import { INTRO_MEDIA_MAX_BYTES } from './intro-media.constants';
import { ImportIntroMediaDto } from './dto/import-intro-media.dto';
import { ListIntroMediaDto } from './dto/list-intro-media.dto';
import { IntroMediaService } from './intro-media.service';
import type { IntroMediaFileBody } from './intro-media.types';

const CANNOT_MANAGE = 'Demo-restricted account cannot manage intro';

@Controller('intro')
export class IntroMediaController {
  constructor(private readonly service: IntroMediaService) {}

  @Get('media/:uuid')
  async serveMedia(@Param('uuid', ParseUUIDPipe) uuid: string, @Res() reply: FastifyReply): Promise<void> {
    this.sendWebp(reply, await this.service.getReaderFile(uuid));
  }

  @Get('admin/media')
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  listMedia(@CurrentUser() user: RequestUser, @Query() query: ListIntroMediaDto, @Res({ passthrough: true }) reply: FastifyReply) {
    this.privateJson(reply);
    return this.service.listMedia(user, query.page, query.size);
  }

  @Post('admin/media')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  async upload(@CurrentUser() user: RequestUser, @Req() req: MultipartRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const upload = await this.readUpload(req);
    this.privateJson(reply);
    return this.service.upload(user, upload.bytes, upload.mimetype);
  }

  @Post('admin/media/import')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  importMedia(@CurrentUser() user: RequestUser, @Body() dto: ImportIntroMediaDto, @Res({ passthrough: true }) reply: FastifyReply) {
    this.privateJson(reply);
    return this.service.importFromHoaThienLien(user, dto.sourceId);
  }

  @Get('admin/media/:uuid')
  @RequirePermission(Permission.ManageAppSettings)
  @ForbidPermission(Permission.DemoRestricted, CANNOT_MANAGE)
  async previewMedia(@CurrentUser() user: RequestUser, @Param('uuid', ParseUUIDPipe) uuid: string, @Res() reply: FastifyReply): Promise<void> {
    this.sendWebp(reply, await this.service.getAdminFile(user, uuid));
  }

  private sendWebp(reply: FastifyReply, file: IntroMediaFileBody): void {
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.type('image/webp');
    reply.send(file.bytes);
  }

  private privateJson(reply: FastifyReply): void {
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
  }

  private async readUpload(req: MultipartRequest): Promise<{ bytes: Buffer; mimetype: string }> {
    try {
      let upload: { bytes: Buffer; mimetype: string } | undefined;
      for await (const part of req.parts({
        limits: {
          fileSize: INTRO_MEDIA_MAX_BYTES,
          files: 1,
          fields: 0,
          parts: 1,
        },
      })) {
        if (part.type !== 'file' || upload) throw new BadRequestException('Exactly one image file is required');
        const bytes = await part.toBuffer();
        if (part.file.truncated) throw new PayloadTooLargeException('Image exceeds 20 MB limit');
        upload = { bytes, mimetype: part.mimetype };
      }
      if (!upload) throw new BadRequestException('No file provided');
      return upload;
    } catch (error) {
      throw mapMultipartError(error);
    }
  }
}

function mapMultipartError(error: unknown): Error {
  const code = (error as { code?: unknown } | null)?.code;
  if (error instanceof PayloadTooLargeException || code === 'FST_REQ_FILE_TOO_LARGE')
    return new PayloadTooLargeException('Image exceeds 20 MB limit');
  if (code === 'FST_FILES_LIMIT' || code === 'FST_FIELDS_LIMIT' || code === 'FST_PARTS_LIMIT') {
    return new BadRequestException('Exactly one image file is required');
  }
  if (
    code === 'FST_INVALID_MULTIPART_CONTENT_TYPE' ||
    code === 'FST_MP_PREMATURE_CLOSE' ||
    code === 'FST_PROTO_VIOLATION' ||
    code === 'FST_INVALID_JSON_FIELD_ERROR' ||
    code === 'ERR_STREAM_PREMATURE_CLOSE'
  ) {
    return new BadRequestException('Invalid multipart upload');
  }
  return error instanceof Error ? error : new BadRequestException('Invalid multipart upload');
}
