import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';

interface PythonFileItem {
  filename: string;
  content: string;
}

function downloadFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function PythonProjectView() {
  const [files, setFiles] = useState<PythonFileItem[]>([]);
  const [activeFile, setActiveFile] = useState<string>('expense_pipeline.py');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedName, setCopiedName] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/python-project')
      .then((res) => {
        if (!res.ok) throw new Error('Failed to load Python project files.');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data.files) ? data.files : [];
        setFiles(list);
        if (list.length > 0) {
          setActiveFile(list[0].filename);
        }
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Unable to load files.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const currentFile = files.find((f) => f.filename === activeFile) ?? files[0];

  const handleCopy = async (item: PythonFileItem) => {
    try {
      await navigator.clipboard.writeText(item.content);
      setCopiedName(item.filename);
      setTimeout(() => setCopiedName(null), 1800);
    } catch {
      // Clipboard blocked in restricted iframe context; fallback to download
      downloadFile(item.filename, item.content);
    }
  };

  return (
    <div className="space-y-6">
      {/* Quick-Start Instructions */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Ruppes_Budget_Tracker — Standalone Python ETL & Dash Suite
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Download these Python modules to run the 240-row INR ETL pipeline, source CSV reconciliation checks, SQLite warehouse loader, and dark-mode Dash dashboard locally.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => files.forEach((f) => downloadFile(f.filename, f.content))}
              disabled={files.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              Download All Files
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-lg border border-slate-800 bg-[#090D16] px-4 py-3 font-mono text-xs text-slate-300 flex flex-wrap items-center gap-x-6 gap-y-2">
          <span className="inline-flex items-center gap-2 text-slate-400">
            <Terminal className="h-3.5 w-3.5 text-cyan-400" />
            Run locally:
          </span>
          <span>pip install -r requirements.txt</span>
          <span className="text-slate-600">→</span>
          <span>python expense_pipeline.py</span>
          <span className="text-slate-600">→</span>
          <span>python dashboard_app.py</span>
        </div>
      </section>

      {/* File Viewer */}
      <section className="rounded-xl border border-slate-800 bg-[#111827] overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-4 py-3">
          <div
            role="tablist"
            aria-label="Python Project Files"
            className="flex flex-wrap items-center gap-1"
          >
            {files.map((file) => (
              <button
                key={file.filename}
                type="button"
                role="tab"
                aria-selected={currentFile?.filename === file.filename}
                onClick={() => setActiveFile(file.filename)}
                className={`rounded-md px-3 py-1.5 font-mono text-xs transition-colors whitespace-nowrap ${
                  currentFile?.filename === file.filename
                    ? 'bg-slate-800 text-slate-100 font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {file.filename}
              </button>
            ))}
          </div>

          {currentFile && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopy(currentFile)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {copiedName === currentFile.filename ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy File
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => downloadFile(currentFile.filename, currentFile.content)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B1120] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                Download {currentFile.filename}
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-400">Loading Python project files...</div>
        ) : error ? (
          <div role="alert" className="p-6 text-sm text-red-400">
            {error}
          </div>
        ) : currentFile ? (
          <div className="max-h-[560px] overflow-auto bg-[#0B1120] p-4">
            <pre className="font-mono text-xs leading-relaxed text-slate-200 whitespace-pre">
              {currentFile.content}
            </pre>
          </div>
        ) : null}
      </section>
    </div>
  );
}
