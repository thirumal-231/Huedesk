import { useCallback, useEffect, useRef, useState } from 'react';
import { useApi, type Doc } from '../../lib/api';

const STATUS_STYLE: Record<Doc['status'], string> = {
  queued: 'bg-slate-100 text-slate-700',
  processing: 'bg-amber-100 text-amber-800',
  ready: 'bg-emerald-100 text-emerald-800',
  failed: 'bg-red-100 text-red-800',
};

export default function Documents() {
  const { request } = useApi();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => request<Doc[]>('/admin/documents').then(setDocs).catch((e) => setError(e.message)), [request]);
  useEffect(() => { load(); }, [load]);

  // poll while anything is still being processed
  const pending = docs.some((d) => d.status === 'queued' || d.status === 'processing');
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(load, 2000);
    return () => clearInterval(t);
  }, [pending, load]);

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setBusy(true);
    setError(null);
    const form = new FormData();
    form.append('file', file);
    if (title.trim()) form.append('title', title.trim());
    try {
      await request('/admin/documents', { method: 'POST', body: form });
      setTitle('');
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (d: Doc) => {
    if (!confirm(`Delete "${d.title}"? The bot will stop using it.`)) return;
    await request(`/admin/documents/${d.id}`, { method: 'DELETE' });
    load();
  };

  const reindex = async (d: Doc) => {
    await request(`/admin/documents/${d.id}/reindex`, { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={upload} className="rounded-xl border bg-white p-4 shadow-sm">
        <h2 className="font-semibold">Upload a troubleshooting document</h2>
        <p className="mt-1 text-sm text-slate-500">PDF, DOCX, Markdown or TXT, up to 25 MB. Use clear headings per problem; the bot answers better.</p>
        <div className="mt-3 flex flex-col gap-2 md:flex-row">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title (optional, defaults to file name)" className="flex-1 rounded-lg border px-3 py-2" />
          <input ref={fileInput} type="file" accept=".pdf,.docx,.md,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" />
          <button disabled={!file || busy} className="rounded-lg bg-indigo-600 px-4 py-2 text-white disabled:opacity-40">
            {busy ? 'Uploading…' : 'Upload'}
          </button>
        </div>
        {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
      </form>

      <div className="overflow-x-auto rounded-xl border bg-white shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-slate-50 text-slate-500">
            <tr><th className="p-3">Title</th><th className="p-3">Status</th><th className="p-3">Chunks</th><th className="p-3">Size</th><th className="p-3">Uploaded</th><th className="p-3" /></tr>
          </thead>
          <tbody>
            {docs.map((d) => (
              <tr key={d.id} className="border-b last:border-0">
                <td className="p-3"><div className="font-medium">{d.title}</div><div className="text-xs text-slate-400">{d.fileName}</div></td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_STYLE[d.status]}`}>{d.status}</span>
                  {d.error && <div className="mt-1 max-w-xs text-xs text-red-600">{d.error}</div>}
                </td>
                <td className="p-3">{d.chunkCount}</td>
                <td className="p-3">{formatSize(d.sizeBytes)}</td>
                <td className="p-3">{new Date(d.createdAt).toLocaleString()}</td>
                <td className="whitespace-nowrap p-3 text-right">
                  <button onClick={() => reindex(d)} className="mr-3 text-indigo-600 hover:underline">Re-index</button>
                  <button onClick={() => remove(d)} className="text-red-600 hover:underline">Delete</button>
                </td>
              </tr>
            ))}
            {docs.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-400">No documents yet. Upload one to give the bot something to answer from.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// 512 → "512 B", 20480 → "20 KB", 3145728 → "3.0 MB"
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
