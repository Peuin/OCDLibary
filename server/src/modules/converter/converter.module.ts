import { Module } from '@nestjs/common';

import { ConverterClientService } from './converter-client.service';

@Module({
  providers: [ConverterClientService],
  exports: [ConverterClientService],
})
export class ConverterModule {}
