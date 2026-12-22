"""Optional desktop front end. The CLI in extract_pdf.py is the only extraction implementation."""

from pathlib import Path
import queue
import subprocess
import sys
import threading
import tkinter as tk
from tkinter import ttk, filedialog, messagebox
import webbrowser

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pdf_gemini_review import config_path, load_api_key, mask_api_key, save_api_key, test_api_key


class Picker:
    def __init__(self, root):
        self.root = root
        self.busy = False
        self.results = queue.Queue()
        self.worker = None
        root.title("Maelstrom · PDF extraction")
        root.configure(bg="#f6f8f6")
        root.geometry("720x660")
        root.minsize(650, 640)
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

        ttk.Separator(pane, orient="horizontal").grid(row=8, column=0, columnspan=3, sticky="ew", pady=(14, 6))
        ghead = tk.Frame(pane, bg="#f6f8f6")
        ghead.grid(row=9, column=0, columnspan=3, sticky="ew", pady=(2, 4))
        tk.Label(
            ghead,
            text="Google Gemini (optional cloud cross-check)",
            font=("Segoe UI", 10, "bold"),
            bg="#f6f8f6",
            fg=dark,
        ).pack(side="left")
        self.key_badge = tk.StringVar()
        tk.Label(ghead, textvariable=self.key_badge, font=("Segoe UI", 9), bg="#f6f8f6", fg="#436364").pack(
            side="right"
        )
        self.refresh_key_badge()

        self.gemini_modes = {
            "Decision 2 audit (fast triage & QA, 0 output tokens)": "audit",
            "Decision 2 + Flash visual re-read on flagged pages": "visual",
            "Decision 2 + Flash visual re-read on every page": "visual-all",
        }
        self.gemini_mode = tk.StringVar(value=next(iter(self.gemini_modes)))
        self.gemini_combo = ttk.Combobox(
            pane, textvariable=self.gemini_mode, values=list(self.gemini_modes), state="readonly", width=54
        )
        self.gemini_combo.grid(row=10, column=0, columnspan=2, ipady=3, sticky="ew")
        self.gemini_pages = tk.StringVar()
        pages_box = tk.Frame(pane, bg="#f6f8f6")
        pages_box.grid(row=10, column=2, padx=(7, 0), sticky="ew")
        tk.Label(pages_box, text="Pages:", font=("Segoe UI", 9), bg="#f6f8f6", fg="#436364").pack(side="left")
        pages_entry = ttk.Entry(pages_box, textvariable=self.gemini_pages, width=10, font=("Segoe UI", 9))
        pages_entry.pack(side="left", fill="x", expand=True, padx=(4, 0))
        self.actions.append(pages_entry)

        self.gemini_btn = tk.Button(
            pane,
            text="Compare with Gemini",
            command=self.launch_gemini,
            bg="#1b5e7a",
            activebackground="#144960",
            activeforeground="white",
            fg="white",
            cursor="hand2",
            borderwidth=0,
            font=("Segoe UI", 10, "bold"),
            pady=7,
        )
        self.gemini_btn.grid(row=11, column=0, sticky="ew", pady=(8, 0))
        self.key_btn = ttk.Button(pane, text="Gemini API key…", command=self.edit_gemini_key)
        self.key_btn.grid(row=11, column=1, columnspan=2, padx=(7, 0), pady=(8, 0), sticky="nsew")
        self.actions.extend([self.gemini_btn, self.key_btn])
        tk.Label(
            pane,
            text="Optional cloud check: sends PDF pages to Google Gemini API. Leave Pages blank for all pages. Drafts stay unchanged.",
            fg="#436364",
            bg="#f6f8f6",
            font=("Segoe UI", 9),
            wraplength=640,
            justify="left",
        ).grid(row=12, column=0, columnspan=3, sticky="w", pady=(6, 0))

        self.bar = ttk.Progressbar(pane, mode="indeterminate")
        self.bar.grid(row=13, column=0, columnspan=3, sticky="ew", pady=(12, 6))
        self.status = tk.StringVar(value="Choose a source to begin. Previous runs resume automatically.")
        tk.Label(pane, textvariable=self.status, bg="#f6f8f6", fg=dark, justify="left", wraplength=640).grid(
            row=14, column=0, columnspan=3, sticky="w"
        )
        if len(sys.argv) > 1:
            self.source(sys.argv[1])

    def refresh_key_badge(self):
        key, source = load_api_key()
        if key:
            src_note = "env" if source.startswith("env:") else "saved"
            self.key_badge.set(f"API key ({src_note}): {mask_api_key(key)}")
        else:
            self.key_badge.set("API key: Not configured")

    def edit_gemini_key(self):
        if self.busy:
            return
        dlg = tk.Toplevel(self.root)
        dlg.title("Google Gemini API key")
        dlg.configure(bg="#f6f8f6")
        dlg.geometry("520x250")
        dlg.resizable(False, False)
        dlg.transient(self.root)
        dlg.grab_set()

        frame = tk.Frame(dlg, bg="#f6f8f6", padx=18, pady=14)
        frame.pack(fill="both", expand=True)
        tk.Label(
            frame,
            text="Paste your Google AI Studio / Gemini API key",
            font=("Segoe UI", 10, "bold"),
            bg="#f6f8f6",
            fg="#112d35",
        ).pack(anchor="w")
        tk.Label(
            frame,
            text=f"Saved privately outside the repo at:\n{config_path()}",
            font=("Segoe UI", 8),
            bg="#f6f8f6",
            fg="#436364",
            justify="left",
        ).pack(anchor="w", pady=(2, 8))

        current_key, _ = load_api_key()
        key_var = tk.StringVar(value=current_key or "")
        show_var = tk.BooleanVar(value=False)
        entry = ttk.Entry(frame, textvariable=key_var, font=("Consolas", 10), show="•")
        entry.pack(fill="x", ipady=4)

        def toggle_show():
            entry.configure(show="" if show_var.get() else "•")

        ttk.Checkbutton(frame, text="Show key", variable=show_var, command=toggle_show).pack(
            anchor="w", pady=(4, 6)
        )
        msg_var = tk.StringVar(value="")
        tk.Label(frame, textvariable=msg_var, bg="#f6f8f6", fg="#112d35", wraplength=480, justify="left").pack(
            anchor="w", pady=(0, 8)
        )

        btns = tk.Frame(frame, bg="#f6f8f6")
        btns.pack(fill="x", side="bottom")

        def do_save():
            save_api_key(key_var.get())
            self.refresh_key_badge()
            dlg.destroy()

        def do_clear():
            save_api_key("")
            key_var.set("")
            self.refresh_key_badge()
            msg_var.set("Saved key cleared.")

        def do_test():
            candidate = key_var.get().strip()
            if not candidate:
                msg_var.set("Enter an API key first.")
                return
            msg_var.set("Testing against gemini-decision-2…")

            def worker():
                try:
                    info = test_api_key(candidate)
                    dlg.after(
                        0,
                        lambda: msg_var.set(
                            f"Key works! ({info['model']}, {info['elapsedMs']} ms)"
                        ),
                    )
                except Exception as exc:
                    err = str(exc)
                    dlg.after(0, lambda: msg_var.set(f"Test failed: {err[:160]}"))

            threading.Thread(target=worker, daemon=True).start()

        ttk.Button(btns, text="Save", command=do_save).pack(side="right", padx=(6, 0))
        ttk.Button(btns, text="Cancel", command=dlg.destroy).pack(side="right", padx=(6, 0))
        ttk.Button(btns, text="Test key", command=do_test).pack(side="left")
        ttk.Button(btns, text="Clear saved", command=do_clear).pack(side="left", padx=(6, 0))
        entry.focus_set()

    def launch_gemini(self):
        if self.busy:
            return
        key, _ = load_api_key()
        if not key:
            self.edit_gemini_key()
            key, _ = load_api_key()
            if not key:
                return
        self.launch(compare=True, gemini_mode=self.gemini_modes[self.gemini_mode.get()])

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

    def launch(self, compare=False, gemini_mode="off"):
        if self.busy:
            return
        if not self.src.get().strip() or not self.dest.get().strip():
            messagebox.showwarning("Missing path", "Select a PDF or folder and a private output directory.")
            return
        self.output = Path(self.dest.get()).resolve()
        self.comparing = compare
        self.using_gemini = gemini_mode != "off"
        if compare and not (self.output / "extraction.json").is_file():
            messagebox.showwarning("Draft required", "Select an existing extraction folder or extract first.")
            return
        self.busy = True
        for b in self.actions:
            b.configure(state="disabled")
        self.combo.configure(state="disabled")
        self.gemini_combo.configure(state="disabled")
        self.bar.start()
        self.status.set("Running Gemini cross-check…" if self.using_gemini else "Checking book files…")
        args = [sys.executable, "-I", "-B", "-X", "utf8"]
        if compare:
            # Prefer the optional isolated model environment only for local Docling comparison.
            if not self.using_gemini:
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
            if self.using_gemini:
                args.extend(["--gemini", gemini_mode, "--skip-local", "--numbers", "off"])
                pages = self.gemini_pages.get().strip()
                if pages:
                    args.extend(["--pages", pages])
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
            self.gemini_combo.configure(state="readonly")
            if kind == "done":
                self.status.set("Ready for review. " + str(self.output))
                webbrowser.open((self.output / "index.html").as_uri())
            elif getattr(self, "using_gemini", False):
                self.status.set("Gemini review incomplete. Your extraction is unchanged.")
                messagebox.showerror("Could not complete Gemini review", txt)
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
