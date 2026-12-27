import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const compose = readFileSync(resolve(__dirname, '../../../docker-compose.yml'), 'utf8');

describe('Docker compose library root', () => {
  it('pins the app browse root to the /books mount', () => {
    expect(compose).toMatch(/^\s+LIBRARY_BROWSE_ROOT: \/books$/m);
    expect(compose).not.toMatch(/LIBRARY_BROWSE_ROOT:\s*\$\{/);
  });

  it('keeps the configurable host book folder mounted at /books', () => {
    expect(compose).toMatch(/^\s+- \$\{BOOKS_HOST_PATH:-\.\/books\}:\/books$/m);
  });
});
