import type { EditTool, MapEditorProps } from "./editorTypes";

export function editorToolButton({ tool, setTool }: Pick<MapEditorProps, "tool" | "setTool">) {
  return (id: EditTool, icon: string, title: string) => (
    <button key={String(id)} type="button" className={tool === id ? "me-tool on" : "me-tool"} aria-pressed={tool === id} title={title} aria-label={title} data-edit-tool={id ?? "none"} onClick={() => setTool(tool === id ? null : id)}>
      {icon}
    </button>
  );
}
