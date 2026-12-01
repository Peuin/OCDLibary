import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { RequestUser } from '../../common/types/request-user';
import { ContentSearchService } from './content-search.service';

@Controller('content-search')
export class ContentSearchController {
  constructor(private readonly service: ContentSearchService) {}

  @Get()
  search(
    @CurrentUser() user: RequestUser,
    @Query('q') q = '',
    @Query('mode') mode = 'hybrid',
    @Query('libraryId') libraryId?: string,
    @Query('page') page = '1',
    @Query('pageSize') pageSize = '20',
  ) {
    if (mode !== 'keyword' && mode !== 'hybrid') throw new BadRequestException('mode must be keyword or hybrid');
    const requestedLibraryId = parseOptionalPositiveInt(libraryId);
    const pageNumber = parsePositiveInt(page, 'page');
    const pageSizeNumber = parsePositiveInt(pageSize, 'pageSize');
    if (pageSizeNumber > 100) throw new BadRequestException('pageSize must not exceed 100');
    return this.service.search(user, q, mode, requestedLibraryId, pageNumber, pageSizeNumber);
  }
}

function parsePositiveInt(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new BadRequestException(`${name} must be a positive integer`);
  return parsed;
}

function parseOptionalPositiveInt(value: string | undefined): number | undefined {
  return value === undefined || value === '' ? undefined : parsePositiveInt(value, 'libraryId');
}
