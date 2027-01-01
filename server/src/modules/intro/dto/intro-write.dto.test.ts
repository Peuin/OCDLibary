import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { IntroCommunityPatchDto, IntroCommunityWriteDto, IntroSectionWriteDto, IntroWriteDto } from './intro-write.dto';

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

function meta(type: unknown) {
  return { type: 'body', metatype: type } as never;
}

describe('intro write DTOs through the production ValidationPipe options', () => {
  it('accepts a well-formed write payload', async () => {
    const payload = { revision: 0, sections: { banner: {} } };
    await expect(pipe.transform(payload, meta(IntroWriteDto))).resolves.toEqual(payload);
  });

  it('rejects extra top-level properties because forbidNonWhitelisted is on', async () => {
    for (const [type, payload] of [
      [IntroWriteDto, { revision: 0, sections: {}, injected: true }],
      [IntroSectionWriteDto, { revision: 0, value: {}, injected: 'x' }],
      [IntroCommunityWriteDto, { revision: 0, item: {}, injected: 1 }],
      [IntroCommunityPatchDto, { revision: 0, changes: {}, injected: null }],
    ] as const) {
      await expect(pipe.transform(payload, meta(type))).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('does not coerce the revision from strings or booleans', async () => {
    for (const revision of ['0', '3', true, 1.5, -1, null, undefined]) {
      await expect(pipe.transform({ revision, sections: {} }, meta(IntroWriteDto))).rejects.toBeInstanceOf(BadRequestException);
    }
  });

  it('requires the payload object to be an object', async () => {
    for (const sections of ['x', 5, null, true]) {
      await expect(pipe.transform({ revision: 0, sections }, meta(IntroWriteDto))).rejects.toBeInstanceOf(BadRequestException);
    }
    await expect(pipe.transform({ revision: 0 }, meta(IntroWriteDto))).rejects.toBeInstanceOf(BadRequestException);
    await expect(pipe.transform({ revision: 0, changes: 'x' }, meta(IntroCommunityPatchDto))).rejects.toBeInstanceOf(BadRequestException);
  });
});
