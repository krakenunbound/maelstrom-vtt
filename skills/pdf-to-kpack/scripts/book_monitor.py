"""Read-only desktop view of an agent's local book job."""

from pathlib import Path
from queue import Empty, Queue
import sys
import threading
import tkinter as tk
from tkinter import ttk
import webbrowser

sys.path.insert(0, str(Path(__file__).resolve().parent))
from book_job import dispatch  # noqa: E402


def monitor(window, root):
    root = Path(root).resolve()
    bg = "#f6f8f6"
    window.title("Maelstrom • Book conversion")
    window.configure(bg=bg)
    window.minsize(615, 330)
    pane = tk.Frame(window, bg=bg, padx=24, pady=20)
    pane.pack(fill="both", expand=True)

    def label(size, weight="normal", color="#183941"):
        item = tk.Label(
            pane, justify="left", anchor="w", wraplength=580, font=("Segoe UI", size, weight), bg=bg, fg=color
        )
        item.pack(fill="x", pady=4)
        return item

    title = label(15, "bold")
    title.configure(text=root.name)
    count = label(10)
    bar = ttk.Progressbar(pane)
    bar.pack(fill="x", pady=7)
    stage = label(11, "bold")
    reason = label(10, color="#8d3c23")
    files = tk.Frame(pane, bg=bg)
    files.pack(fill="x", pady=10)
    results = Queue()

    def fetch():
        try:
            results.put(dispatch("status", root))
        except Exception as e:
            results.put(str(e))

    def start():
        threading.Thread(target=fetch, daemon=True).start()
        window.after(100, poll)

    def poll():
        try:
            state = results.get_nowait()
        except Empty:
            window.after(100, poll)
            return
        for btn in files.winfo_children():
            btn.destroy()
        if isinstance(state, str):
            stage.configure(text="Waiting for a complete job…", fg="#8d3c23")
            reason.configure(text=state[:300])
        else:
            done = state["pages"] - state["remaining"]
            title.configure(text=Path(state["pdf"]).name)
            bar.configure(value=done, maximum=state["pages"])
            pack = state["candidate"]
            count.configure(
                text=f"{done} of {state['pages']} pages reviewed   •   "
                + ("Pack " + pack["sha256"][:12] if pack else "No current candidate")
            )
            stage.configure(text=state["next"], fg="#00685e" if state["ready"] else "#183941")
            reason.configure(text="\n".join(state["blocked"] + state["warnings"])[:400])
            for name, path in [
                ("Review drafts", Path(state["review"])),
                ("Cross-check", Path(state["crossCheck"])),
                ("Evidence", root / "evidence"),
                ("Ready", root / "ready") if state["ready"] else ("Job folder", root),
            ]:
                if path.exists():
                    ttk.Button(files, text=name, command=lambda p=path: webbrowser.open(p.as_uri())).pack(
                        side="left", padx=(0, 7)
                    )
        window.after(15000, start)

    start()


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("Usage: book_monitor.py <job folder>")
    window = tk.Tk()
    monitor(window, sys.argv[1])
    window.mainloop()
