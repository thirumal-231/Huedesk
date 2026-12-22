import { useEffect, useRef, useState } from 'react';
import { shrinkImage } from '../lib/image';

type Props = {
  disabled: boolean;
  onSend: (text: string, image: Blob | null) => void;
};

export default function Composer({ disabled, onSend }: Props) {
  const [text, setText] = useState('');
  const [image, setImage] = useState<Blob | null>(null); // photo waiting to be sent (already shrunk)
  const [preview, setPreview] = useState<string | null>(null); // local URL to show that photo
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  // Free the preview URL's memory when it is replaced or the composer goes away.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const attach = async (file: File | undefined) => {
    setPhotoError(null);
    if (!file) return;
    if (!file.type.startsWith('image/')) return setPhotoError('Please choose a photo.');
    try {
      const small = await shrinkImage(file);
      setImage(small);
      setPreview(URL.createObjectURL(small));
    } catch (e) {
      setPhotoError(e instanceof Error ? e.message : 'Could not use this photo');
    }
  };

  const clearImage = () => {
    setImage(null);
    setPreview(null);
    if (fileInput.current) fileInput.current.value = ''; // lets the same file be picked again
  };

  const submit = () => {
    const t = text.trim();
    if ((!t && !image) || disabled) return;
    onSend(t, image);
    setText('');
    setImage(null); // the chat page makes its own preview of the sent photo
    setPreview(null);
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); submit(); }}
      className="border-t bg-white p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
    >
      {(preview || photoError) && (
        <div className="mb-2 flex items-center gap-2">
          {preview && (
            <div className="relative">
              <img src={preview} alt="Photo to send" className="h-20 w-20 rounded-lg border object-cover" />
              <button
                type="button"
                onClick={clearImage}
                aria-label="Remove photo"
                className="absolute -right-2 -top-2 h-6 w-6 rounded-full bg-slate-700 text-xs text-white"
              >
                ✕
              </button>
            </div>
          )}
          {photoError && <p className="text-sm text-red-600">{photoError}</p>}
        </div>
      )}
      <div className="flex items-end gap-2">
        {/* accept="image/*" lets phones offer the camera as well as the gallery */}
        <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => attach(e.target.files?.[0])} />
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={disabled}
          aria-label="Attach a photo"
          title="Attach a photo"
          className="h-11 w-11 shrink-0 rounded-xl border text-lg hover:bg-slate-50 disabled:opacity-40"
        >
          📷
        </button>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          // pasting a screenshot attaches it
          onPaste={(e) => {
            const file = [...e.clipboardData.files].find((f) => f.type.startsWith('image/'));
            if (file) { e.preventDefault(); attach(file); }
          }}
          rows={1}
          placeholder={image ? 'Add a note about the photo (optional)' : 'Describe your problem… (English or हिंदी)'}
          className="max-h-40 min-h-[2.75rem] flex-1 resize-none rounded-xl border px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
        <button
          type="submit"
          disabled={disabled || (!text.trim() && !image)}
          className="h-11 rounded-xl bg-indigo-600 px-4 font-medium text-white disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </form>
  );
}
