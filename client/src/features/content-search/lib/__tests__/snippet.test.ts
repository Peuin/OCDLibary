import { describe, expect, it } from 'vitest'
import { sanitizeContentSearchSnippet } from '../snippet'

describe('sanitizeContentSearchSnippet', () => {
  it('keeps mark tags and escapes active content', () => {
    const clean = sanitizeContentSearchSnippet('hello <mark>world</mark>')

    expect(clean).toBe('hello <mark>world</mark>')
  })

  it.each([
    '<script>alert(1)</script><mark>safe</mark>',
    '<img src=x onerror="alert(1)"><mark>safe</mark>',
    '<a href="javascript:alert(1)" onclick="alert(1)">link</a>',
    '<iframe src="https://evil.test"></iframe><mark>safe</mark>',
  ])('strips XSS vector %#', (input) => {
    const clean = sanitizeContentSearchSnippet(input)

    expect(clean).not.toMatch(/script|onerror|onclick|javascript:|iframe|img/i)
    expect(clean).not.toContain('<a')
  })

  it('strips attributes from mark elements', () => {
    expect(sanitizeContentSearchSnippet('<mark onclick="alert(1)" style="color:red">hit</mark>')).toBe('<mark>hit</mark>')
  })
})
