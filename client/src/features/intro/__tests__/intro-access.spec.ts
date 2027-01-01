import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref, type Ref } from 'vue'
import type { RouteRecordRaw } from 'vue-router'
import { Permission } from '@bookorbit/types'

type TestUser = { isSuperuser: boolean; permissions: string[] }

const mocks = vi.hoisted(() => ({
  user: null as unknown as Ref<TestUser | null>,
  toastError: vi.fn<(message: string) => void>(),
}))

vi.mock('@/features/auth/composables/useAuth', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('vue-sonner', () => ({ toast: { error: (message: string) => mocks.toastError(message) } }))

const { canManageIntro, introEditGuard } = await import('../lib/intro-access')
const { routes } = await import('@/router')
const { safeHttpsUrl } = await import('../lib/intro-url')

function findRoute(records: RouteRecordRaw[], name: string): RouteRecordRaw | undefined {
  for (const record of records) {
    if (record.name === name) return record
    const child = record.children ? findRoute(record.children, name) : undefined
    if (child) return child
  }
  return undefined
}

beforeEach(() => {
  mocks.user = ref<TestUser | null>(null)
  mocks.toastError.mockReset()
})

describe('canManageIntro', () => {
  it.each<[string, TestUser | null, boolean]>([
    ['nobody', null, false],
    ['a reader', { isSuperuser: false, permissions: [] }, false],
    ['ManageAppSettings', { isSuperuser: false, permissions: [Permission.ManageAppSettings] }, true],
    ['a superuser', { isSuperuser: true, permissions: [] }, true],
    ['demo with ManageAppSettings', { isSuperuser: false, permissions: [Permission.ManageAppSettings, Permission.DemoRestricted] }, false],
    ['demo superuser', { isSuperuser: true, permissions: [Permission.DemoRestricted] }, false],
  ])('%s → %s', (_label, user, allowed) => {
    expect(canManageIntro(user)).toBe(allowed)
  })
})

describe('/gioi-thieu/chinh-sua guard', () => {
  it('lets an admin through', () => {
    mocks.user.value = { isSuperuser: false, permissions: [Permission.ManageAppSettings] }

    expect(introEditGuard()).toBe(true)
    expect(mocks.toastError).not.toHaveBeenCalled()
  })

  it.each<[string, TestUser]>([
    ['a reader', { isSuperuser: false, permissions: [] }],
    ['a demo admin', { isSuperuser: false, permissions: [Permission.ManageAppSettings, Permission.DemoRestricted] }],
    ['a demo superuser', { isSuperuser: true, permissions: [Permission.DemoRestricted] }],
  ])('sends %s back to the read page with a notice', (_label, user) => {
    mocks.user.value = user

    expect(introEditGuard()).toEqual({ name: 'intro' })
    expect(mocks.toastError).toHaveBeenCalledWith('You do not have permission to edit the About page.')
  })

  it('is wired on the lazy intro-edit route under the app layout, next to the read route', () => {
    const edit = findRoute(routes, 'intro-edit')
    const read = findRoute(routes, 'intro')

    expect(read?.path).toBe('/gioi-thieu')
    expect(edit?.path).toBe('/gioi-thieu/chinh-sua')
    expect(edit?.beforeEnter).toBe(introEditGuard)
    expect(typeof edit?.component).toBe('function')
    expect(routes[0]?.children?.some((child) => child.name === 'intro-edit')).toBe(true)
  })
})

describe('safeHttpsUrl', () => {
  it.each([
    ['https://example.org/hien-phap', 'https://example.org/hien-phap'],
    ['http://example.org', null],
    ['javascript:alert(1)', null],
    ['data:text/html,hi', null],
    ['https://user:pass@example.org', null],
    ['/gioi-thieu', null],
    ['https://example.org/\nx', null],
  ])('%s → %s', (input, expected) => {
    expect(safeHttpsUrl(input)).toBe(expected)
  })
})
