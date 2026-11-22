/// <reference types="vite/client" />

/**
 * File System Access "save file" picker. Present in Chromium-based browsers;
 * the export path falls back to an in-memory Blob download when missing.
 * (lib.dom ships the writable stream types but not the picker entry point.)
 */
interface SaveFilePickerAcceptType {
  description?: string;
  accept: Record<string, string | string[]>;
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: SaveFilePickerAcceptType[];
  excludeAcceptAllOption?: boolean;
  id?: string;
}

interface Window {
  showSaveFilePicker?: (options?: SaveFilePickerOptions) => Promise<FileSystemFileHandle>;
}
