import 'reflect-metadata';

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { HOA_THIEN_LIEN_TEXT_LIMITS } from '@bookorbit/types';

import { UpdateHoaThienLienDto } from './update-hoa-thien-lien.dto';

const validDetails = {
  title: 'Thánh Gioan của Thập Giá',
  description: 'Tiểu sử ngắn.\n\nHãy yêu thương.',
  date: '14/12 · 1542-1591',
};

function instantiate(overrides: Record<string, unknown> = {}) {
  return plainToInstance(UpdateHoaThienLienDto, { ...validDetails, ...overrides });
}

async function errorsFor(overrides: Record<string, unknown> = {}) {
  return validate(instantiate(overrides));
}

describe('UpdateHoaThienLienDto', () => {
  it('accepts the three-field contract and trims string values', async () => {
    const dto = instantiate({ title: '  Tên ảnh  ', description: '  Mô tả  ', date: '  13/12  ' });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto).toMatchObject({ title: 'Tên ảnh', description: 'Mô tả', date: '13/12' });
  });

  it('accepts empty title and description plus a null date', async () => {
    await expect(errorsFor({ title: '', description: '', date: null })).resolves.toHaveLength(0);
  });

  it('normalizes blank date input to null', async () => {
    const dto = instantiate({ date: '   ' });
    await expect(validate(dto)).resolves.toHaveLength(0);
    expect(dto.date).toBeNull();
  });

  it.each(['title', 'description', 'date'])('requires %s', async (field) => {
    const input = { ...validDetails } as Record<string, unknown>;
    delete input[field];
    const errors = await validate(plainToInstance(UpdateHoaThienLienDto, input));
    expect(errors.map((error) => error.property)).toContain(field);
  });

  it.each([
    ['title', 1],
    ['title', null],
    ['description', false],
    ['description', null],
    ['date', 13],
    ['date', false],
  ])('rejects invalid %s values', async (field, value) => {
    const errors = await errorsFor({ [field]: value });
    expect(errors.map((error) => error.property)).toContain(field);
  });

  it.each([
    ['title', HOA_THIEN_LIEN_TEXT_LIMITS.title + 1],
    ['description', HOA_THIEN_LIEN_TEXT_LIMITS.description + 1],
    ['date', HOA_THIEN_LIEN_TEXT_LIMITS.date + 1],
  ])('rejects %s longer than its shared limit', async (field, length) => {
    const errors = await errorsFor({ [field]: 'x'.repeat(length) });
    expect(errors.map((error) => error.property)).toContain(field);
  });
});
