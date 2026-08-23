import { useEditor } from "../store";
import { importFiles, loadProjectFile } from "./media";

type InputAttrs = Record<string, string>;

function pickFile(accept: string, attrs?: InputAttrs, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.multiple = multiple;
    for (const [key, value] of Object.entries(attrs ?? {})) {
      input.setAttribute(key, value);
    }
    input.onchange = () => {
      resolve(Array.from(input.files ?? []));
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

export async function saveProjectFile(): Promise<void> {
  const project = useEditor.getState().project;
  if (!project) return;
  const json = JSON.stringify(project, null, 2);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${project.meta.name || "project"}.vproj`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function openProjectDialog(): Promise<void> {
  const files = await pickFile(".vproj,.json");
  if (files[0]) await loadProjectFile(files[0]);
}

export async function importMediaDialog(): Promise<void> {
  const files = await pickFile("image/*,video/*", undefined, true);
  if (files.length > 0) await importFiles(files);
}

export async function importFolderDialog(): Promise<void> {
  const files = await pickFile("", { webkitdirectory: "", directory: "" }, true);
  if (files.length === 0) return;
  const groupOf = (file: File & { webkitRelativePath?: string }): string | undefined => {
    const parts = (file.webkitRelativePath ?? "").split("/").filter(Boolean);
    return parts.length <= 1 ? undefined : parts.slice(0, -1).join("/");
  };
  await importFiles(files, groupOf);
}
