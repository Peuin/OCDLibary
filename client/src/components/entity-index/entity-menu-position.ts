export function entityMenuPosition(event: MouseEvent) {
  // Keyboard activation has no pointer coordinates. Anchor to the focused control.
  if (event.detail === 0 && event.clientX === 0 && event.clientY === 0 && event.currentTarget instanceof HTMLElement) {
    const { left, bottom } = event.currentTarget.getBoundingClientRect()
    return { x: left, y: bottom }
  }
  return { x: event.clientX, y: event.clientY }
}
