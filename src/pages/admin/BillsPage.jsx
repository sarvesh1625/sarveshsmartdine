// Admin → Bills: GST settings + list of issued bills.
import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import toast from 'react-hot-toast';
import { BillModal } from '../../components/admin/BillView';

const today = () => new Date().toISOString().slice(0, 10);
const inp = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2.5 text-white text-sm outline-none focus:border-[#e94560]';

function Settings() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['bill-settings'], queryFn: () => api.get('/bills/settings').then((r) => r.data.data) });
  const [f, setF] = useState(null);
  useEffect(() => { if (data) setF({ ...data, gst_enabled: !!data.gst_enabled }); }, [data]);
  const save = useMutation({
    mutationFn: () => api.put('/bills/settings', f),
    onSuccess: () => { toast.success('Billing settings saved'); qc.invalidateQueries(['bill-settings']); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save'),
  });
  if (!f) return <div className="h-40 bg-white/5 rounded-2xl animate-pulse" />;
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  return (
    <div className="bg-white/5 border border-white/5 rounded-2xl p-5 space-y-4">
      <label className="flex items-center justify-between cursor-pointer">
        <div>
          <div className="text-white font-bold">Charge GST on bills</div>
          <div className="text-white/40 text-xs">Off = plain bills with no tax lines. Existing orders are never changed.</div>
        </div>
        <input type="checkbox" checked={f.gst_enabled} onChange={(e) => set('gst_enabled', e.target.checked)} className="w-5 h-5 accent-[#e94560]" />
      </label>
      {f.gst_enabled && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <div><div className="text-white/50 text-xs mb-1">GSTIN</div>
              <input className={inp} value={f.gstin || ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} placeholder="36ABCDE1234F1Z5" maxLength={15} /></div>
            <div><div className="text-white/50 text-xs mb-1">GST rate % (total of CGST + SGST)</div>
              <input className={inp} type="number" step="0.5" min="0" max="28" value={f.gst_rate} onChange={(e) => set('gst_rate', e.target.value)} /></div>
          </div>
          <div>
            <div className="text-white/50 text-xs mb-1">How are your menu prices set?</div>
            <div className="grid sm:grid-cols-2 gap-2">
              {[['inclusive', 'Prices include GST', 'Bill splits the tax out of the price. Customer pays the same amount as today.'],
                ['exclusive', 'GST is added on top', 'Bill adds GST to the total. Bill total will be higher than the order amount.']].map(([v, t, d]) => (
                <button key={v} type="button" onClick={() => set('tax_mode', v)}
                  className={`text-left p-3 rounded-xl border ${f.tax_mode === v ? 'border-[#e94560] bg-[#e94560]/10' : 'border-white/10 bg-white/5'}`}>
                  <div className="text-white text-sm font-bold">{t}</div><div className="text-white/40 text-xs mt-0.5">{d}</div>
                </button>
              ))}
            </div>
          </div>
          <div><div className="text-white/50 text-xs mb-1">Legal / registered name (optional)</div>
            <input className={inp} value={f.legal_name || ''} onChange={(e) => set('legal_name', e.target.value)} /></div>
        </>
      )}
      <div className="grid sm:grid-cols-2 gap-3">
        <div><div className="text-white/50 text-xs mb-1">Bill number prefix</div>
          <input className={inp} value={f.bill_prefix || ''} onChange={(e) => set('bill_prefix', e.target.value)} maxLength={10} /></div>
        <div><div className="text-white/50 text-xs mb-1">Footer message</div>
          <input className={inp} value={f.footer_note || ''} onChange={(e) => set('footer_note', e.target.value)} maxLength={200} /></div>
      </div>
      <div><div className="text-white/50 text-xs mb-1">Address on bill (blank = restaurant address)</div>
        <input className={inp} value={f.bill_address || ''} onChange={(e) => set('bill_address', e.target.value)} maxLength={300} /></div>
      <p className="text-white/30 text-xs">Please confirm your GST rate and registration with your CA. MenuVia only calculates what you enter here.</p>
      <button onClick={() => save.mutate()} disabled={save.isPending}
        className="bg-[#e94560] text-white font-black px-6 py-3 rounded-xl text-sm disabled:opacity-50">
        {save.isPending ? 'Saving…' : 'Save settings'}
      </button>
    </div>
  );
}

function List() {
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState(today());
  const [open, setOpen] = useState(null);
  const { data, isLoading } = useQuery({
    queryKey: ['bills', from, to],
    queryFn: () => api.get(`/bills?from=${from}&to=${to}&limit=100`).then((r) => r.data),
  });
  return (
    <div>
      <div className="flex gap-2 mb-4 flex-wrap items-center">
        <input type="date" className={inp + ' !w-auto'} value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-white/30">to</span>
        <input type="date" className={inp + ' !w-auto'} value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {data?.summary && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[['Bills', data.summary.bills], ['Total', '₹' + Number(data.summary.total).toFixed(0)], ['GST', '₹' + Number(data.summary.tax).toFixed(2)]].map(([l, v]) => (
            <div key={l} className="bg-white/5 rounded-xl p-3"><div className="text-white/40 text-xs">{l}</div><div className="text-white font-black">{v}</div></div>
          ))}
        </div>
      )}
      {isLoading ? <div className="h-32 bg-white/5 rounded-xl animate-pulse" /> : !data?.data?.length ? (
        <p className="text-white/30 text-center py-12">No bills in this period. Open an order and tap “Bill” to create one.</p>
      ) : (
        <div className="space-y-2">
          {data.data.map((b) => (
            <button key={b.id} onClick={() => setOpen(b.id)} className="w-full flex items-center justify-between bg-white/5 hover:bg-white/10 border border-white/5 rounded-xl p-3 text-left">
              <div><div className="text-white font-bold text-sm">{b.bill_number}</div>
                <div className="text-white/40 text-xs">{b.table ? `Table ${b.table} · ` : ''}{new Date(b.created_at).toLocaleString('en-IN')}</div></div>
              <div className="text-right"><div className="text-white font-black">₹{b.grand_total.toFixed(2)}</div>
                {b.gst_applied && <div className="text-white/30 text-xs">GST ₹{(b.cgst + b.sgst).toFixed(2)}</div>}</div>
            </button>
          ))}
        </div>
      )}
      {open && <BillModal billId={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

export default function BillsPage() {
  const [tab, setTab] = useState('bills');
  return (
    <div className="p-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-black text-white mb-4">Bills &amp; GST</h1>
      <div className="flex gap-2 mb-5">
        {[['bills', 'Bills'], ['settings', 'GST settings']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-xl text-sm font-semibold border ${tab === k ? 'bg-[#e94560] border-[#e94560] text-white' : 'bg-white/5 border-white/5 text-white/50'}`}>{l}</button>
        ))}
      </div>
      {tab === 'bills' ? <List /> : <Settings />}
    </div>
  );
}