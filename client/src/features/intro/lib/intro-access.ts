import type { RouteLocationRaw } from 'vue-router'
import { toast } from 'vue-sonner'
import { Permission } from '@bookorbit/types'
import { i18n } from '@/i18n'
import { useAuth } from '@/features/auth/composables/useAuth'

interface IntroAccessUser {
  isSuperuser?: boolean
  permissions?: readonly string[] | null
}

/**
 * Who may edit the intro page: ManageAppSettings (superusers hold every permission) and never a
 * demo account. DemoRestricted is an explicit deny, so it wins even over a superuser, the same way
 * the server's ForbidPermission does. The edit button and the route guard share this predicate.
 */
export function canManageIntro(user: IntroAccessUser | null | undefined): boolean {
  if (!user) return false
  const permissions = user.permissions ?? []
  if (permissions.includes(Permission.DemoRestricted)) return false
  return user.isSuperuser === true || permissions.includes(Permission.ManageAppSettings)
}

/**
 * `beforeEnter` for `/gioi-thieu/chinh-sua`. The global auth guard has already sent visitors
 * without a session to the login page, so only the permission is left to check. Runs before the
 * lazy editor chunk is fetched, so a reader never downloads the admin code.
 */
export function introEditGuard(): true | RouteLocationRaw {
  const { user } = useAuth()
  if (canManageIntro(user.value)) return true
  toast.error(i18n.global.t('intro.editDenied'))
  return { name: 'intro' }
}
