import { useMemo, useState, type FormEvent } from 'react';
import { Copy, Plus, RefreshCw, CalendarPlus, Trash2, Search, Unlink } from 'lucide-react';
import type { ClientKeyRecord } from '../../types';

interface UserKeysPanelProps {
  clients: ClientKeyRecord[];
  onCreate: (payload: { name: string; plan: string; durationDays: number; customKey?: string }) => Promise<void>;
  onToggleStatus: (id: string) => Promise<void>;
  onExtendDays: (id: string, days: number) => Promise<void>;
  onRegenerate: (id: string) => Promise<void>;
  onUnbind?: (id: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (text: string, tone?: 'default' | 'success' | 'warning' | 'error') => void;
}

export function UserKeysPanel({
  clients,
  onCreate,
  onToggleStatus,
  onExtendDays,
  onRegenerate,
  onUnbind,
  onDelete,
  onNotify,
}: UserKeysPanelProps) {
  const [name, setName] = useState('');
  const [plan, setPlan] = useState('Agency Pro');
  const [days, setDays] = useState('30');
  const [customKey, setCustomKey] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ClientKeyRecord['status']>('all');

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.key.toLowerCase().includes(q) ||
        c.plan.toLowerCase().includes(q)
      );
    });
  }, [clients, searchQuery, statusFilter]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreate({
      name: name.trim(),
      plan,
      durationDays: Number(days) || 30,
      customKey: customKey.trim() || undefined,
    });
    setName('');
    setCustomKey('');
  };

  return (
    <div className="flex flex-col gap-4">
      <form
        onSubmit={handleSubmit}
        className="bg-surface border border-border-subtle rounded-[10px] p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Nama client / tim baru..."
          required
          className="lg:col-span-3 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[13px] text-on-surface focus:outline-none focus:border-promo"
        />
        <select
          aria-label="Pilih paket langganan"
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
          className="lg:col-span-2 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle text-[12px] text-on-surface"
        >
          <option value="Creator Starter">Creator Starter</option>
          <option value="Seller Pro">Seller Pro</option>
          <option value="Agency Pro">Agency Pro</option>
          <option value="VIP Brand">VIP Brand</option>
        </select>
        <input
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          aria-label="Durasi hari"
          placeholder="Hari"
          className="lg:col-span-2 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface focus:outline-none focus:border-promo"
        />
        <input
          type="text"
          value={customKey}
          onChange={(e) => setCustomKey(e.target.value)}
          placeholder="Custom key (opsional)"
          className="lg:col-span-3 h-10 px-3 rounded-[8px] bg-canvas border border-border-subtle font-mono text-[12px] text-on-surface focus:outline-none focus:border-promo"
        />
        <button
          type="submit"
          className="lg:col-span-2 h-10 px-4 rounded-[8px] bg-primary text-on-primary text-[12px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Buat Key</span>
        </button>
      </form>

      {/* Search & Status Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-on-surface-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama client, key, atau paket..."
            className="w-full h-9 pl-8 pr-3 rounded-[8px] bg-surface border border-border-subtle text-[12px] text-on-surface focus:outline-none focus:border-promo"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(['all', 'Aktif', 'Hampir Habis', 'Nonaktif'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`h-8 px-3 rounded-[8px] text-[11px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                statusFilter === st
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface border border-border-subtle text-on-surface-muted hover:text-on-surface'
              }`}
            >
              {st === 'all' ? `Semua (${clients.length})` : st}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-surface border border-border-subtle rounded-[10px] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-border-subtle bg-canvas/50 text-[11px] font-medium text-on-surface-muted">
              <th className="py-2.5 px-4">Client</th>
              <th className="py-2.5 px-3">Secret Key</th>
              <th className="py-2.5 px-3">Paket</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Sisa Hari</th>
              <th className="py-2.5 px-3 text-right">Login</th>
              <th className="py-2.5 px-4 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle text-[13px]">
            {filteredClients.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-[12px] text-on-surface-muted">
                  Tidak ada client yang cocok dengan filter saat ini.
                </td>
              </tr>
            ) : (
              filteredClients.map((c) => {
                const targetKeyId = c.keyFingerprint || c.id;
                return (
                  <tr key={targetKeyId} className="hover:bg-surface-elevated/40">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-on-surface">{c.name}</div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-on-surface-muted mt-0.5">
                        <span>{c.lastActive}</span>
                        <span>·</span>
                        <span className={c.boundUid ? 'text-success font-medium' : 'text-on-surface-muted'}>
                          {c.boundUid ? 'Terhubung Akun Google' : 'Siap Dipakai'}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[12px] text-promo whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(c.key).catch(() => {});
                          onNotify(`Secret Key ${c.key} disalin`, 'success');
                        }}
                        className="inline-flex items-center gap-1.5 hover:underline cursor-pointer"
                      >
                        <span>{c.key}</span>
                        <Copy className="w-3 h-3 text-on-surface-muted" />
                      </button>
                    </td>
                    <td className="py-3 px-3 text-[12px] text-on-surface-muted whitespace-nowrap">
                      {c.plan}
                    </td>
                    <td className="py-3 px-3 text-[12px] font-semibold whitespace-nowrap">
                      <span
                        className={
                          c.status === 'Aktif'
                            ? 'text-success'
                            : c.status === 'Hampir Habis'
                            ? 'text-warning'
                            : 'text-error'
                        }
                      >
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-on-surface">
                      {c.daysLeft}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-on-surface">
                      {c.usage.toLocaleString('id-ID')}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void onExtendDays(targetKeyId, 30)}
                          title="Perpanjang 30 hari"
                          aria-label={`Perpanjang 30 hari ${c.name}`}
                          className="h-8 w-8 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface inline-flex items-center justify-center cursor-pointer"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 text-success" />
                        </button>
                        {c.boundUid && onUnbind && (
                          <button
                            type="button"
                            onClick={() => void onUnbind(targetKeyId)}
                            title="Lepas ikatan akun Google"
                            aria-label={`Lepas ikatan akun ${c.name}`}
                            className="h-8 w-8 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface inline-flex items-center justify-center cursor-pointer"
                          >
                            <Unlink className="w-3.5 h-3.5 text-warning" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onRegenerate(targetKeyId)}
                          title="Ganti Secret Key"
                          aria-label={`Regenerate key ${c.name}`}
                          className="h-8 w-8 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-on-surface inline-flex items-center justify-center cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5 text-promo" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onToggleStatus(targetKeyId)}
                          className="h-8 px-2.5 rounded-[8px] bg-surface-elevated hover:bg-surface-hover text-[11px] font-medium text-on-surface cursor-pointer"
                        >
                          {c.status === 'Nonaktif' ? 'Aktifkan' : 'Nonaktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDelete(targetKeyId)}
                          aria-label={`Hapus client ${c.name}`}
                          className="h-8 w-8 rounded-[8px] bg-surface-elevated hover:bg-error-bg/60 text-on-surface-muted hover:text-error inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
