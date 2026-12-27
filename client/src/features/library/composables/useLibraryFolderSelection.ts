import { ref } from 'vue'
import { consolidateFolderPaths, normalizeFolderPath } from './folder-paths'

interface FolderSelectionOptions {
  folders: () => string[]
  updateFolders: (folders: string[]) => void
  updatePickerOpen: (open: boolean) => void
}

export function useLibraryFolderSelection(options: FolderSelectionOptions) {
  const pickerOpen = ref(false)

  function openPicker() {
    pickerOpen.value = true
    options.updatePickerOpen(true)
  }

  function closePicker() {
    pickerOpen.value = false
    options.updatePickerOpen(false)
  }

  function addBrowsedFolders(paths: string[]) {
    updateWith(paths)
    closePicker()
  }

  function removeFolder(path: string) {
    options.updateFolders(options.folders().filter((folder) => normalizeFolderPath(folder) !== normalizeFolderPath(path)))
  }

  function updateWith(paths: string[]) {
    options.updateFolders(consolidateFolderPaths([...options.folders(), ...paths]))
  }

  return {
    pickerOpen,
    openPicker,
    closePicker,
    addBrowsedFolders,
    removeFolder,
  }
}
