"""Optional desktop front end. The CLI in extract_pdf.py is the only extraction implementation."""

from pathlib import Path
import queue
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import webbrowser


class Picker:
    def __init__(self, root):
        self.root = root
        self.busy = False
        self.results = queue.Queue()
        self.worker = None
        root.title("Maelstrom · PDF extraction")
        root.configure(bg="#f6f8f6")
        root.geometry("690x535")
        root.minsize(620, 525)
        root.protocol("WM_DELETE_WINDOW", self.close)
        root.columnconfigure(0, weight=1)
        dark = "#112d35"
        top = tk.Frame(root, bg=dark, padx=24, pady=14)
        top.grid(row=0, column=0, sticky="ew")
        tk.Label(top, text="M A E L S T R O M", font=("Segoe UI", 9, "bold"), bg=dark, fg="#8ee6cf").pack(
            anchor="w"
        )
        tk.Label(top, text="Extract a book", font=("Segoe UI", 19, "bold"), bg=dark, fg="white").pack(
            anchor="w"
        )
        pane = tk.Frame(root, padx=24, pady=12, bg="#f6f8f6")
        pane.grid(row=1, column=0, sticky="nsew")
        pane.columnconfigure(0, weight=1)

        def label(row, txt):
            tk.Label(pane, text=txt, font=("Segoe UI", 10, "bold"), bg="#f6f8f6", fg=dark).grid(
                column=0, row=row, columnspan=3, sticky="w", pady=(6, 4)
            )

        self.src = tk.StringVar()
        self.dest = tk.StringVar()
        self.mode = tk.StringVar(value="Compare embedded OCR with a second reading")
        self.actions = []

        def button(row, col, txt, fn):
            b = ttk.Button(pane, text=txt, command=fn)
            b.grid(row=row, column=col, sticky="ew", padx=(7, 0))
            self.actions.append(b)

        label(0, "PDF or folder of PDFs")
        label(2, "Private output folder")
        for row, v in [(1, self.src), (3, self.dest)]:
            entry = ttk.Entry(pane, textvariable=v, font=("Segoe UI", 10))
            entry.grid(row=row, column=0, ipady=3, sticky="ew")
            self.actions.append(entry)
        button(1, 1, "Choose PDF", self.choose_pdf)
        button(1, 2, "Folder", self.choose_folder)
        button(3, 1, "Browse", self.choose_dest)
        button(3, 2, "View agent job", self.view_job)
        label(4, "Text recognition")
        self.modes = {
            self.mode.get(): "compare",
            "Read existing text and OCR missing pages": "auto",
            "Use Tesseract on every page": "always",
            "Use only the existing text layer": "never",
        }
        self.combo = ttk.Combobox(
            pane, textvariable=self.mode, values=list(self.modes), state="readonly", width=54
        )
        self.combo.grid(row=5, column=0, columnspan=3, ipady=3, sticky="ew")
        tk.Label(
            pane,
            text="Extract first. Compare an existing draft with Docling using local models.",
            fg="#436364",
            bg="#f6f8f6",
            font=("Segoe UI", 10),
        ).grid(column=0, row=6, columnspan=3, sticky="w", pady=12)
        self.start = tk.Button(
            pane,
            text="Extract and review",
            command=self.launch,
            bg="#00685e",
            activebackground="#005949",
            activeforeground="white",
            fg="white",
            cursor="hand2",
            borderwidth=0,
            font=("Segoe UI", 11, "bold"),
            pady=8,
        )
        self.start.grid(row=7, column=0, sticky="ew")
        self.compare = ttk.Button(pane, text="Compare layout offline", command=lambda: self.launch(True))
        self.compare.grid(row=7, column=1, columnspan=2, padx=(7, 0), sticky="nsew")
        self.actions.extend([self.start, self.compare])
        self.bar = ttk.Progressbar(pane, mode="indeterminate")
        self.bar.grid(row=8, column=0, columnspan=3, sticky="ew", pady=(15, 6))
        self.status = tk.StringVar(value="Choose a source to begin. Previous runs resume automatically.")
        tk.Label(pane, textvariable=self.status, bg="#f6f8f6", fg=dark, justify="left", wraplength=550).grid(
            row=9, column=0, columnspan=3, sticky="w"
        )
        if len(sys.argv) > 1:
            self.source(sys.argv[1])

    def view_job(self):
        folder = filedialog.askdirectory(title="Choose a book job containing job.json")
        if not folder:
            return
        if not (Path(folder) / "job.json").is_file():
            messagebox.showerror("Book conversion", "Select the folder containing job.json.")
            return
        subprocess.Popen(
            [sys.executable, "-I", "-B", str(Path(__file__).with_name("book_monitor.py")), folder],
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )

    def source(self, value):
        if value:
            path = Path(value).resolve()
            self.src.set(str(path))
            name = path.stem if path.is_file() else path.name
            dest = path.parent / (name + " - MVTT drafts")
            workspace = Path(Path(__file__).resolve().anchor) / "workspace" / (name + "-Extraction")
            if not (dest / "extraction.json").is_file() and (workspace / "extraction.json").is_file():
                dest = workspace
            self.dest.set(str(dest))

    def choose_pdf(self):
        self.source(filedialog.askopenfilename(filetypes=[("PDF book", "*.pdf")]))

    def choose_folder(self):
        self.source(filedialog.askdirectory(title="Choose the folder containing the PDFs"))

    def choose_dest(self):
        dest = filedialog.askdirectory(title="Choose a dedicated output folder")
        if dest:
            self.dest.set(dest)

    def close(self):
        if self.busy:
            messagebox.showinfo(
                "Extracting", "Extraction is still running. Close this window when it finishes."
            )
        else:
            self.root.destroy()

    def launch(self, compare=False):
        if self.busy:
            return
        if not self.src.get().strip() or not self.dest.get().strip():
            messagebox.showwarning("Missing path", "Select a PDF or folder and a private output directory.")
            return
        self.output = Path(self.dest.get()).resolve()
        self.comparing = compare
        if compare and not (self.output / "extraction.json").is_file():
            messagebox.showwarning("Draft required", "Select an existing extraction folder or extract first.")
            return
        self.busy = True
        for b in self.actions:
            b.configure(state="disabled")
        self.combo.configure(state="disabled")
        self.bar.start()
        self.status.set("Checking book files…")
        args = [sys.executable, "-I", "-B", "-X", "utf8"]
        if compare:
            # Prefer the optional isolated model environment only for comparison.
            models = Path(Path(__file__).resolve().anchor) / "workspace" / "mvtt-pdf-models"
            if (models / "pyvenv.cfg").is_file() and (models / "Scripts/python.exe").is_file():
                args[0] = str(models / "Scripts/python.exe")
            name = self.output.name.removesuffix("-Extraction").removesuffix(" - MVTT drafts")
            target = self.output.with_name(name + "-Model-Review")
            args.extend(
                [
                    str(Path(__file__).with_name("pdf_model_review.py")),
                    self.src.get(),
                    "--drafts",
                    str(self.output),
                    "--out",
                    str(target),
                ]
            )
            self.output = target
        else:
            args.extend(
                [
                    str(Path(__file__).with_name("extract_pdf.py")),
                    self.src.get(),
                    "--out",
                    str(self.output),
                    "--ocr",
                    self.modes[self.mode.get()],
                ]
            )
        self.worker = threading.Thread(target=self.run, args=(args,), daemon=True)
        self.worker.start()
        self.root.after(160, self.tick)

    def run(self, args):
        try:
            with subprocess.Popen(
                args,
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                text=True,
                encoding="utf8",
                errors="replace",
            ) as proc:
                lines = []
                for line in proc.stdout:
                    lines.append(line)
                    self.results.put(("progress", line.strip()))
                self.results.put(("done" if proc.wait() == 0 else "error", "".join(lines)[-1350:]))
        except OSError as e:
            self.results.put(("error", str(e)))

    def tick(self):
        while not self.results.empty():
            kind, txt = self.results.get()
            if kind == "progress":
                self.status.set(txt)
                continue
            self.busy = False
            self.bar.stop()
            for b in self.actions:
                b.configure(state="normal")
            self.combo.configure(state="readonly")
            if kind == "done":
                self.status.set("Ready for review. " + str(self.output))
                webbrowser.open((self.output / "index.html").as_uri())
            elif self.comparing:
                self.status.set("Layout review incomplete. Your extraction is unchanged.")
                messagebox.showerror("Could not complete local layout review", txt)
            else:
                self.status.set("Extraction incomplete. Completed pages are kept for the next run.")
                messagebox.showerror("Could not complete extraction", txt)
        if self.busy:
            self.root.after(160, self.tick)


if __name__ == "__main__":
    root = tk.Tk()
    Picker(root)
    root.mainloop()
