import { BadRequestException } from '@nestjs/common';

/** The EPUB contains META-INF/encryption.xml, so its sections cannot be translated. */
export class DrmProtectedError extends BadRequestException {
  constructor() {
    super('Encrypted EPUB not supported');
  }
}

/** The provider row was deleted after the job was queued. */
export class ProviderRemovedError extends Error {
  constructor() {
    super('Translation provider removed');
    this.name = 'ProviderRemovedError';
  }
}
