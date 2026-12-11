import { Controller, Get, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SearchService } from './search.service';
import { ApiResult } from '../../common/response';
import { CurrentUser, LoginUser } from '../auth/current-user.decorator';

/**
 * 全局搜索（D1）。
 */
@ApiTags('全局搜索')
@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  @ApiOperation({ summary: '跨业务全局搜索' })
  async search(@Query() query: any, @CurrentUser() user: LoginUser) {
    const types = query.types
      ? String(query.types)
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : undefined;
    return ApiResult.ok(
      await this.searchService.search(
        query.keyword ?? query.q ?? '',
        types,
        Number(query.limit ?? 10),
        user,
      ),
    );
  }

  @Get('suggest')
  @ApiOperation({ summary: '搜索建议（顶栏下拉）' })
  async suggest(@Query() query: any, @CurrentUser() user: LoginUser) {
    return ApiResult.ok(
      await this.searchService.suggest(query.keyword ?? query.q ?? '', user),
    );
  }
}
