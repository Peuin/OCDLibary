import { Permission } from '@bookorbit/types';

import { PERMISSION_KEY } from '../../common/decorators/require-permission.decorator';
import { HoaThienLienController } from './hoa-thien-lien.controller';

const requiredPermission = (method: keyof HoaThienLienController) =>
  Reflect.getMetadata(PERMISSION_KEY, HoaThienLienController.prototype[method]) as Permission | undefined;

describe('HoaThienLienController permissions', () => {
  it.each(['upload', 'remove', 'saveDisplay', 'updateDetails'] as const)('limits %s to users who manage app settings', (method) => {
    expect(requiredPermission(method)).toBe(Permission.ManageAppSettings);
  });

  it.each(['list', 'pickRandom', 'getDisplay', 'serveFile', 'serveThumbnail'] as const)('opens %s to every signed-in user', (method) => {
    expect(requiredPermission(method)).toBeUndefined();
    expect(Reflect.getMetadata(PERMISSION_KEY, HoaThienLienController)).toBeUndefined();
  });
});
