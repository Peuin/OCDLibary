import { createReadStream } from 'fs';

import { Controller, Get, HttpCode, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import type { FastifyReply } from 'fastify';
import { Permission } from '@bookorbit/types';

import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { contentDispositionHeader } from '../../common/utils/content-disposition.utils';
import { PdfConversionService } from './pdf-conversion.service';

@Controller('books/files/:fileId/pdf')
@RequirePermission(Permission.LibraryDownload)
export class PdfConversionController {
  constructor(private readonly service: PdfConversionService) {}

  @Get()
  status(@Param('fileId', ParseIntPipe) fileId: number, @CurrentUser() user: RequestUser) {
    return this.service.getStatus(fileId, user);
  }

  @Post()
  @HttpCode(202)
  request(@Param('fileId', ParseIntPipe) fileId: number, @CurrentUser() user: RequestUser) {
    return this.service.request(fileId, user);
  }

  @Get('download')
  async download(@Param('fileId', ParseIntPipe) fileId: number, @CurrentUser() user: RequestUser, @Res() reply: FastifyReply) {
    const { path, size, filename } = await this.service.getDownload(fileId, user);
    reply.header('Content-Disposition', contentDispositionHeader('attachment', filename, 'download'));
    reply.header('Content-Length', size);
    reply.type('application/pdf');
    reply.send(createReadStream(path));
  }
}
