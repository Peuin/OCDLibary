import { BadRequestException, Controller, Delete, Get, Headers, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import type { FastifyReply } from 'fastify';
import { createReadStream } from 'node:fs';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { contentDispositionHeader } from '../../common/utils/content-disposition.utils';
import type { MultipartRequest } from '../../common/types/multipart-request';
import type { RequestUser } from '../../common/types/request-user';
import { TranslationFileService } from './translation-file.service';
import { TranslationFileFieldsDto } from './dto/translation-file.dto';

@Controller('books/:bookId/translation-files')
export class TranslationFileController {
  constructor(private readonly service: TranslationFileService) {}
  @Get() list(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser) {
    return this.service.list(bookId, user);
  }
  @Post()
  @RequirePermission(Permission.LibraryUpload)
  async upload(@Param('bookId', ParseIntPipe) bookId: number, @CurrentUser() user: RequestUser, @Req() req: MultipartRequest) {
    const part = await req.file({ limits: { fileSize: 100 * 1024 * 1024, files: 1 } });
    if (!part) throw new BadRequestException('No file provided');
    const fields = part.fields as Record<string, { value?: unknown } | undefined>;
    const language = fields.language?.value;
    const label = fields.label?.value;
    if (typeof language !== 'string' || (label !== undefined && typeof label !== 'string'))
      throw new BadRequestException('Invalid translation file fields');
    const dto = plainToInstance(TranslationFileFieldsDto, { language, label });
    if (validateSync(dto).length) throw new BadRequestException({ code: 'INVALID_FIELDS' });
    return this.service.upload(bookId, user, part.filename, part.mimetype, dto.language, dto.label, part.file);
  }
  @Get(':id/serve')
  async serve(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser,
    @Headers('range') range: string | undefined,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.service.resolve(bookId, id, user);
    let start = 0;
    let end = file.size - 1;
    let status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) return reply.code(416).header('Content-Range', `bytes */${file.size}`).send();
      if (!match[1]) {
        const suffix = Number(match[2]);
        if (!Number.isSafeInteger(suffix) || suffix <= 0) return reply.code(416).header('Content-Range', `bytes */${file.size}`).send();
        start = Math.max(0, file.size - suffix);
      } else start = Number(match[1]);
      if (match[1] && match[2]) end = Math.min(Number(match[2]), file.size - 1);
      if (start >= file.size || end < start) return reply.code(416).header('Content-Range', `bytes */${file.size}`).send();
      status = 206;
    }
    const length = end - start + 1;
    reply
      .code(status)
      .type(file.mime)
      .header('Accept-Ranges', 'bytes')
      .header('Content-Length', length)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store');
    if (status === 206) reply.header('Content-Range', `bytes ${start}-${end}/${file.size}`);
    return reply.send(createReadStream(file.path, { start, end }));
  }
  @Get(':id/download')
  @RequirePermission(Permission.LibraryDownload)
  async download(
    @Param('bookId', ParseIntPipe) bookId: number,
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: RequestUser,
    @Res() reply: FastifyReply,
  ) {
    const file = await this.service.resolve(bookId, id, user);
    return reply
      .type(file.mime)
      .header('Content-Length', file.size)
      .header('X-Content-Type-Options', 'nosniff')
      .header('Cache-Control', 'private, no-store')
      .header('Content-Disposition', contentDispositionHeader('attachment', file.row.originalName, 'translation-file'))
      .send(createReadStream(file.path));
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermission(Permission.LibraryDeleteBooks)
  remove(@Param('bookId', ParseIntPipe) bookId: number, @Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.service.remove(bookId, id, user);
  }
}
