import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, Res } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import type { FastifyReply } from 'fastify';
import { Permission } from '@bookorbit/types';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { TranslationJobService } from './translation-job.service';
import { TargetDto } from './dto/translation.dto';
@Controller('books/:bookId/files/:fileId/translations')
export class TranslationJobController {
  constructor(private readonly jobs: TranslationJobService) {}
  @Get() list(@Param('bookId', ParseIntPipe) book: number, @Param('fileId', ParseIntPipe) file: number, @CurrentUser() user: RequestUser) {
    return this.jobs.list(book, file, user);
  }
  @Post('estimate')
  @HttpCode(200)
  @RequirePermission(Permission.ReaderAiTranslate)
  estimate(
    @Param('bookId', ParseIntPipe) book: number,
    @Param('fileId', ParseIntPipe) file: number,
    @CurrentUser() user: RequestUser,
    @Body() dto: TargetDto,
  ) {
    return this.jobs.estimate(book, file, user, dto.targetLang);
  }
  @Post()
  @HttpCode(202)
  @RequirePermission(Permission.ReaderAiTranslate)
  create(
    @Param('bookId', ParseIntPipe) book: number,
    @Param('fileId', ParseIntPipe) file: number,
    @CurrentUser() user: RequestUser,
    @Body() dto: TargetDto,
  ) {
    return this.jobs.create(book, file, user, dto.targetLang);
  }
  @Delete(':jobId')
  @HttpCode(204)
  @RequirePermission(Permission.ReaderAiTranslate)
  remove(
    @Param('bookId', ParseIntPipe) book: number,
    @Param('fileId', ParseIntPipe) file: number,
    @Param('jobId', ParseIntPipe) job: number,
    @CurrentUser() user: RequestUser,
  ) {
    return this.jobs.remove(book, file, job, user);
  }
  @Get(':jobId/download') async download(
    @Param('bookId', ParseIntPipe) book: number,
    @Param('fileId', ParseIntPipe) file: number,
    @Param('jobId', ParseIntPipe) job: number,
    @CurrentUser() user: RequestUser,
    @Res() reply: FastifyReply,
  ) {
    const { path, size } = await this.jobs.download(book, file, job, user);
    return reply
      .type('application/epub+zip')
      .header('Content-Length', size)
      .header('Content-Disposition', `attachment; filename="translation-${job}.epub"`)
      .send(createReadStream(path));
  }
}
