import { ArrayMaxSize, ArrayMinSize, IsArray, IsIn } from 'class-validator';

import { DASHBOARD_WIDGET_BATCH_MAX, DATA_WIDGET_TYPES, type DataWidgetType } from '@bookorbit/types';

export class DashboardWidgetBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DASHBOARD_WIDGET_BATCH_MAX)
  @IsIn(DATA_WIDGET_TYPES, { each: true })
  widgets!: DataWidgetType[];
}
