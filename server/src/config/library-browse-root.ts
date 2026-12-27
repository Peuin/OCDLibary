import { parse, resolve, sep } from 'path';

export const PRODUCTION_LIBRARY_BROWSE_ROOT = '/books';
export const DEVELOPMENT_LIBRARY_BROWSE_ROOT = resolve(__dirname, '../../../local/books');
export const FILESYSTEM_ROOT_LIBRARY_BROWSE_ROOT_ERROR = 'LIBRARY_BROWSE_ROOT must not resolve to the filesystem root';
export const SYSTEM_PATH_LIBRARY_BROWSE_ROOT_ERROR = 'LIBRARY_BROWSE_ROOT must not point to a protected system directory';
export const PRODUCTION_LIBRARY_BROWSE_ROOT_ERROR = 'LIBRARY_BROWSE_ROOT must resolve to /books in production';

const BLOCKED_SYSTEM_PATHS = ['/proc', '/sys', '/dev', '/run', '/var/run', '/etc', '/root'];

export function defaultLibraryBrowseRoot(nodeEnv: string | undefined): string {
  return nodeEnv === 'production' ? PRODUCTION_LIBRARY_BROWSE_ROOT : DEVELOPMENT_LIBRARY_BROWSE_ROOT;
}

export function isFilesystemRootPath(path: string): boolean {
  const resolved = resolve(path);
  return resolved === parse(resolved).root;
}

export function isBlockedSystemPath(path: string): boolean {
  const resolved = resolve(path);
  return BLOCKED_SYSTEM_PATHS.some((blocked) => resolved === blocked || resolved.startsWith(`${blocked}${sep}`));
}

export function resolveLibraryBrowseRoot(rawPath: string | undefined, nodeEnv: string | undefined): string {
  const resolved = resolve(rawPath?.trim() || defaultLibraryBrowseRoot(nodeEnv));
  if (resolved === parse(resolved).root) throw new Error(FILESYSTEM_ROOT_LIBRARY_BROWSE_ROOT_ERROR);
  if (isBlockedSystemPath(resolved)) throw new Error(SYSTEM_PATH_LIBRARY_BROWSE_ROOT_ERROR);
  if (nodeEnv === 'production' && resolved !== PRODUCTION_LIBRARY_BROWSE_ROOT) {
    throw new Error(PRODUCTION_LIBRARY_BROWSE_ROOT_ERROR);
  }
  return resolved;
}
