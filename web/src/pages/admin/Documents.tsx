import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckIcon, CircleAlertIcon, ClockIcon, FileTextIcon, RefreshCwIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useApi, type Doc } from '../../lib/api';

export default function Documents() {
  const { request } = useApi();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true); // first load only, not the 2-second polling
  const [toDelete, setToDelete] = useState<Doc | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => request<Doc[]>('/admin/documents').then(setDocs).catch((e) => setError(e.message)).finally(() => setLoading(false)), [request]);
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
    await request(`/admin/documents/${d.id}`, { method: 'DELETE' });
    load();
  };

  const reindex = async (d: Doc) => {
    await request(`/admin/documents/${d.id}/reindex`, { method: 'POST' });
    load();
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Upload a troubleshooting document</CardTitle>
          <CardDescription>PDF, DOCX, Markdown or TXT, up to 25 MB. Use clear headings per problem; the bot answers better.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={upload} className="flex flex-col gap-4 md:flex-row md:items-end">
            <Field className="md:flex-1">
              <FieldLabel htmlFor="doc-title">Title</FieldLabel>
              <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional, defaults to file name" />
            </Field>
            <Field className="md:flex-1">
              <FieldLabel htmlFor="doc-file">File</FieldLabel>
              <Input id="doc-file" ref={fileInput} type="file" accept=".pdf,.docx,.md,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
            <Button type="submit" disabled={!file || busy}>
              {busy ? <><Spinner /> Uploading…</> : <><UploadIcon /> Upload</>}
            </Button>
          </form>
          {error && (
            <Alert variant="destructive" className="mt-4">
              <CircleAlertIcon />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3" role="status" aria-label="Loading documents">
              <Skeleton className="h-10" /><Skeleton className="h-10" /><Skeleton className="h-10" />
            </div>
          ) : docs.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon"><FileTextIcon /></EmptyMedia>
                <EmptyTitle>No documents yet</EmptyTitle>
                <EmptyDescription>Upload one to give the bot something to answer from.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            // "hidden md:table-cell" columns only fit on wider screens; phones show them under the title
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Title</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Chunks</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Size</TableHead>
                  <TableHead className="hidden md:table-cell">Uploaded</TableHead>
                  <TableHead><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {docs.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="whitespace-normal wrap-anywhere">
                      <div className="font-medium">{d.title}</div>
                      <div className="text-xs text-muted-foreground">{d.fileName}</div>
                      <div className="text-xs text-muted-foreground md:hidden">
                        {d.chunkCount} chunks · {formatSize(d.sizeBytes)} · {new Date(d.createdAt).toLocaleDateString()}
                      </div>
                      {d.error && <div className="mt-1 text-xs text-destructive">{d.error}</div>}
                    </TableCell>
                    <TableCell><StatusBadge status={d.status} /></TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{d.chunkCount}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{formatSize(d.sizeBytes)}</TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">{new Date(d.createdAt).toLocaleString()}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon-sm" aria-label={`Re-index ${d.title}`} title="Re-index" onClick={() => reindex(d)}>
                        <RefreshCwIcon />
                      </Button>
                      <Button
                        variant="ghost" size="icon-sm" aria-label={`Delete ${d.title}`} title="Delete" className="hover:text-destructive"
                        onClick={() => { setToDelete(d); setConfirmOpen(true); }}
                      >
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${toDelete?.title}"?`}
        description="The bot will stop using it."
        onConfirm={() => { if (toDelete) remove(toDelete); }}
      />
    </div>
  );
}

function StatusBadge({ status }: { status: Doc['status'] }) {
  if (status === 'failed') return <Badge variant="destructive"><CircleAlertIcon /> failed</Badge>;
  if (status === 'processing') return <Badge variant="secondary"><Spinner /> processing</Badge>;
  if (status === 'queued') return <Badge variant="outline"><ClockIcon /> queued</Badge>;
  return <Badge variant="secondary"><CheckIcon /> ready</Badge>;
}

// 512 → "512 B", 20480 → "20 KB", 3145728 → "3.0 MB"
function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
