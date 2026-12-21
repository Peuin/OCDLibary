import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { AutoSettingsDto } from './auto-settings.dto';
import { ProviderDto, UpdateProviderDto } from './translation.dto';

const errors = async <T extends object>(cls: new () => T, body: object) =>
  (await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);

describe('provider DTO', () => {
  const base = { name: 'lt', baseUrl: 'http://libretranslate:5000' };
  it('does not require model for libretranslate', async () => {
    expect(await errors(ProviderDto, { ...base, type: 'libretranslate' })).toEqual([]);
  });
  it('requires model for openai-compatible, explicit or default', async () => {
    expect(await errors(ProviderDto, { ...base, type: 'openai-compatible' })).toContain('model');
    expect(await errors(ProviderDto, base)).toContain('model');
  });
  it('rejects unknown types and out-of-range minDelayMs', async () => {
    expect(await errors(ProviderDto, { ...base, type: 'deepl' })).toContain('type');
    expect(await errors(ProviderDto, { ...base, type: 'libretranslate', minDelayMs: 60001 })).toContain('minDelayMs');
    expect(await errors(ProviderDto, { ...base, type: 'libretranslate', minDelayMs: 500 })).toEqual([]);
  });
  it('accepts partial updates', async () => {
    expect(await errors(UpdateProviderDto, { minDelayMs: 0 })).toEqual([]);
  });
});

describe('auto settings DTO', () => {
  it('accepts a partial body and a null runAsUserId', async () => {
    expect(await errors(AutoSettingsDto, { enabled: true, runAsUserId: null })).toEqual([]);
  });
  it('rejects unknown languages, queue limits out of range and extra fields', async () => {
    expect(await errors(AutoSettingsDto, { targetLang: 'xx', queueLimit: 51, cursorFileId: 0 })).toEqual(
      expect.arrayContaining(['targetLang', 'queueLimit', 'cursorFileId']),
    );
  });
});
