import { useState, type FormEvent } from 'react';
import { Folder, FolderPlus, X, BookmarkCheck } from 'lucide-react';
import { SmartImage } from '../ui/SmartImage';
import { useWorkspace } from '../../context/WorkspaceContext';

export function SaveToCollectionModal() {
  const {
    saveModalTarget,
    closeSaveModal,
    collections,
    savedItems,
    saveItemToFolder,
    createCollectionFolder,
  } = useWorkspace();

  const [selectedFolder, setSelectedFolder] = useState('col_default');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  if (!saveModalTarget) return null;

  const handleSave = async () => {
    const validId = collections.some((c) => c.id === selectedFolder)
      ? selectedFolder
      : collections[0]?.id || 'col_default';
    await saveItemToFolder(saveModalTarget, validId);
    setCreating(false);
    setNewName('');
    setNewDesc('');
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const folder = await createCollectionFolder(newName, newDesc);
    if (folder) {
      setSelectedFolder(folder.id);
      setCreating(false);
      setNewName('');
      setNewDesc('');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-collection-title"
    >
      <div className="w-full max-w-[460px] bg-surface border border-border-subtle rounded-[10px] shadow-2xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-border-subtle flex items-center justify-between gap-3">
          <div>
            <h2 id="save-collection-title" className="font-headline text-[16px] font-bold text-on-surface">
              Simpan ke Koleksi
            </h2>
            <p className="text-[12px] text-on-surface-muted">
              Pilih folder koleksi atau buat folder riset baru.
            </p>
          </div>
          <button
            type="button"
            onClick={closeSaveModal}
            aria-label="Tutup modal simpan koleksi"
            className="p-1.5 rounded-[8px] text-on-surface-muted hover:text-on-surface hover:bg-surface-elevated cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4">
          {/* Item preview */}
          <div className="flex items-center gap-3 p-3 rounded-[8px] bg-canvas border border-border-subtle">
            <SmartImage
              src={saveModalTarget.thumb}
              alt={saveModalTarget.title}
              className="w-12 h-12 rounded-[6px] object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[13px] font-semibold text-on-surface line-clamp-1">
                {saveModalTarget.title}
              </div>
              <div className="text-[11px] text-on-surface-muted mt-0.5">
                {saveModalTarget.cat} · {saveModalTarget.m1Label}: {saveModalTarget.m1Val}
              </div>
            </div>
          </div>

          {/* Folder list */}
          <div className="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto">
            {collections.map((folder) => {
              const count = savedItems.filter(
                (i) => (i.collectionId || 'col_default') === folder.id
              ).length;
              const active = selectedFolder === folder.id;
              return (
                <button
                  key={folder.id}
                  type="button"
                  onClick={() => setSelectedFolder(folder.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-[8px] border transition-colors flex items-center justify-between gap-3 cursor-pointer ${
                    active
                      ? 'border-promo bg-promo-container/35 text-on-surface'
                      : 'border-border-subtle bg-canvas hover:bg-surface-elevated text-on-surface'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Folder className={`w-4 h-4 shrink-0 ${active ? 'text-promo' : 'text-on-surface-muted'}`} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{folder.name}</div>
                      {folder.description && (
                        <div className="text-[11px] text-on-surface-muted truncate">
                          {folder.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums shrink-0">
                    {count} item
                  </span>
                </button>
              );
            })}
          </div>

          {/* Inline new folder form */}
          {!creating ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="w-full h-9 px-3 rounded-[8px] border border-dashed border-border-subtle hover:border-promo text-[12px] font-medium text-on-surface-muted hover:text-promo inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>Buat Folder Baru</span>
            </button>
          ) : (
            <form onSubmit={handleCreateFolder} className="p-3 rounded-[8px] bg-canvas border border-border-subtle flex flex-col gap-2">
              <label htmlFor="new-folder-name" className="text-[11px] font-medium text-on-surface">
                Nama Folder Baru
              </label>
              <input
                id="new-folder-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Contoh: Kandidat Live Streaming"
                className="h-9 px-3 rounded-[6px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Deskripsi singkat (opsional)"
                className="h-9 px-3 rounded-[6px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="h-8 px-3 rounded-[6px] text-[11px] font-medium text-on-surface-muted hover:text-on-surface cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="h-8 px-3 rounded-[6px] bg-primary text-on-primary text-[11px] font-semibold cursor-pointer"
                >
                  Buat Folder
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-border-subtle flex items-center justify-end gap-2 bg-canvas/40">
          <button
            type="button"
            onClick={closeSaveModal}
            className="h-9 px-3.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-[12px] font-medium text-on-surface cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            className="h-9 px-4 rounded-[8px] bg-promo-solid text-on-promo-solid text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90"
          >
            <BookmarkCheck className="w-3.5 h-3.5" />
            <span>Simpan Item</span>
          </button>
        </div>
      </div>
    </div>
  );
}
