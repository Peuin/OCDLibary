import { createReadStream, createWriteStream } from 'fs';
import { request as httpRequest, type IncomingMessage } from 'http';
import { request as httpsRequest } from 'https';
import { pipeline } from 'stream/promises';

import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import type { PdfConversionErrorCode } from '@bookorbit/types';

import { converterConfig } from '../../config/config';

const UNREACHABLE_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH']);
const MAX_ERROR_BODY_BYTES = 4_096;

/** The converter never saw the job, so it must not count against the file. */
export class ConverterUnavailableError extends Error {
  override readonly name = 'ConverterUnavailableError';
}

export class ConversionError extends Error {
  override readonly name = 'ConversionError';

  constructor(
    readonly code: PdfConversionErrorCode,
    readonly retryable: boolean,
    message: string,
  ) {
    super(message);
  }
}

export type ConversionOutputFormat = 'pdf' | 'epub';

interface ConvertInput {
  sourcePath: string;
  sizeBytes: number;
  format: string;
  outputPath: string;
  output: ConversionOutputFormat;
}

@Injectable()
export class ConverterClientService {
  constructor(@Inject(converterConfig.KEY) private readonly config: ConfigType<typeof converterConfig>) {}

  isConfigured(): boolean {
    return this.config.url !== undefined;
  }

  get maxSourceBytes(): number {
    return this.config.maxSourceBytes;
  }

  convertToPdf(input: Omit<ConvertInput, 'output'>): Promise<void> {
    return this.convert({ ...input, output: 'pdf' });
  }

  convertToEpub(input: Omit<ConvertInput, 'output'>): Promise<void> {
    return this.convert({ ...input, output: 'epub' });
  }

  private async convert(input: ConvertInput): Promise<void> {
    const signal = AbortSignal.timeout(this.config.timeoutMs);
    try {
      const response = await this.send(input, signal);
      if (response.statusCode !== 200) throw await this.toError(response);
      await pipeline(response, createWriteStream(input.outputPath), { signal });
    } catch (error) {
      if (error instanceof ConversionError || error instanceof ConverterUnavailableError) throw error;
      if (signal.aborted) throw new ConversionError('timeout', true, 'Conversion timed out');
      const code = (error as NodeJS.ErrnoException).code;
      if (code && UNREACHABLE_CODES.has(code)) throw new ConverterUnavailableError(`Converter is unreachable (${code})`);
      throw new ConversionError('conversion_failed', true, error instanceof Error ? error.message : String(error));
    }
  }

  // node:http rather than fetch: fetch gives up after five minutes without response headers, and a
  // large book can legitimately take longer than that to convert.
  private send(input: ConvertInput, signal: AbortSignal): Promise<IncomingMessage> {
    if (!this.config.url) return Promise.reject(new ConverterUnavailableError('Converter is not configured'));
    const url = new URL(`${this.config.url}/convert`);
    url.searchParams.set('format', input.format);
    url.searchParams.set('output', input.output);
    const request = url.protocol === 'https:' ? httpsRequest : httpRequest;

    return new Promise((resolve, reject) => {
      const outgoing = request(url, {
        method: 'POST',
        headers: { 'content-type': 'application/octet-stream', 'content-length': input.sizeBytes },
        signal,
      });
      outgoing.once('response', resolve);
      outgoing.on('error', reject);
      pipeline(createReadStream(input.sourcePath), outgoing).catch(reject);
    });
  }

  private async toError(response: IncomingMessage): Promise<Error> {
    const code = await this.readErrorCode(response);
    switch (response.statusCode) {
      case 503:
        return new ConverterUnavailableError('Converter is busy');
      case 504:
        return new ConversionError('timeout', true, 'Converter timed out');
      case 413:
        return new ConversionError('too_large', false, 'Source file is larger than the converter accepts');
      default:
        return code === 'drm'
          ? new ConversionError('drm', false, 'Source file is DRM protected')
          : new ConversionError('conversion_failed', response.statusCode === 422, `Converter answered ${response.statusCode} ${code ?? ''}`.trim());
    }
  }

  private async readErrorCode(response: IncomingMessage): Promise<string | null> {
    try {
      let body = '';
      for await (const chunk of response) {
        body += String(chunk);
        if (body.length > MAX_ERROR_BODY_BYTES) break;
      }
      const parsed = JSON.parse(body) as { error?: unknown };
      return typeof parsed.error === 'string' ? parsed.error : null;
    } catch {
      return null;
    }
  }
}
