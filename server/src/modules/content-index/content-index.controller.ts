import { BadRequestException, Body, Controller, Get, NotFoundException, Param, ParseIntPipe, Post, Put, Query } from '@nestjs/common';
import { Permission } from '@bookorbit/types';
import { RequirePermission } from '../../common/decorators/require-permission.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { LibraryService } from '../library/library.service';
import { ContentIndexOrchestrator } from './content-index-orchestrator.service';

@Controller('content-index')
@RequirePermission(Permission.ManageLibraries)
export class ContentIndexController {
  constructor(
    private readonly orchestrator: ContentIndexOrchestrator,
    private readonly libraryService: LibraryService,
  ) {}

  @Get('status')
  async status(@CurrentUser() user: RequestUser, @Query('libraryId') libraryId?: string) {
    await this.orchestrator.refreshConfig();
    const libraryIds = await this.libraryService.findAccessibleLibraryIds(user);
    const requestedLibraryId = parseOptionalPositiveInt(libraryId, 'libraryId');
    if (requestedLibraryId !== undefined && !libraryIds.includes(requestedLibraryId)) {
      return {
        libraryId: requestedLibraryId,
        enabled: this.orchestrator.isEnabled(),
        paused: this.orchestrator.isPaused(),
        counts: {},
        embedCounts: {},
        totalFiles: 0,
        processedFiles: 0,
        progressPercent: 0,
      };
    }
    const status = await this.orchestrator.getProgress(libraryIds, requestedLibraryId);
    return { libraryId: requestedLibraryId ?? null, ...status };
  }

  @Get('files')
  async files(
    @CurrentUser() user: RequestUser,
    @Query('status') status = 'failed',
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
    @Query('libraryId') libraryId?: string,
  ) {
    if (status !== 'failed' && status !== 'unsupported') throw new BadRequestException('status must be failed or unsupported');
    const pageNumber = parsePositiveInt(page, 'page');
    const requestedLibraryId = parseOptionalPositiveInt(libraryId, 'libraryId');
    const accessible = await this.libraryService.findAccessibleLibraryIds(user);
    const libraryIds = requestedLibraryId === undefined ? accessible : accessible.includes(requestedLibraryId) ? [requestedLibraryId] : [];
    const size = parsePositiveInt(pageSize, 'pageSize');
    if (size > 100) throw new BadRequestException('pageSize must not exceed 100');
    return this.orchestrator.listUnindexedFiles(status, libraryIds, pageNumber, size);
  }

  @Post('backfill')
  async backfill(@CurrentUser() user: RequestUser, @Body() body: { libraryId?: number } = {}) {
    const libraryIds = await this.libraryService.findAccessibleLibraryIds(user);
    const libraryId = body.libraryId === undefined ? undefined : parsePositiveInt(String(body.libraryId), 'libraryId');
    return { queued: await this.orchestrator.backfill(libraryId, libraryIds) };
  }

  @Post('pause')
  async pause() {
    await this.orchestrator.pause();
    return { paused: true };
  }

  @Post('resume')
  async resume() {
    await this.orchestrator.resume();
    return { paused: false };
  }

  @Put('enabled')
  async setEnabled(@Body() body: { enabled: boolean }) {
    await this.orchestrator.setEnabled(body.enabled === true);
    return { enabled: body.enabled === true };
  }

  @Post('files/:fileId/retry')
  async retry(@Param('fileId', ParseIntPipe) fileId: number, @CurrentUser() user: RequestUser) {
    if (!(await this.orchestrator.retryFile(fileId, await this.libraryService.findAccessibleLibraryIds(user)))) {
      throw new NotFoundException('Retryable content index entry not found');
    }
    return { fileId, retried: true };
  }
}

function parsePositiveInt(value: string, field: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new BadRequestException(`${field} must be a positive integer`);
  return parsed;
}

function parseOptionalPositiveInt(value: string | undefined, field: string): number | undefined {
  return value === undefined || value === '' ? undefined : parsePositiveInt(value, field);
}
