// Bill paper (80mm receipt look) + the modal staff use to print / share it.
// Used by the admin Orders page and the public customer bill page.
import { useEffect, useState } from 'react';
import api from '../../services/api';
import toast from 'react-hot-toast';

const inr = (n) => '₹' + Number(n || 0).toFixed(2);

const PRINT_CSS = `
@media print {
  @page { size: 80mm auto; margin: 0; }
  body * { visibility: hidden !important; }
  #bill-print, #bill-print * { visibility: visible !important; }
  #bill-print { position: absolute; left: 0; top: 0; width: 80mm; box-shadow: none !important; margin: 0 !important; }
}`;

export function BillPaper({ bill }) {
  if (!bill) return null;
  const when = bill.order_time ? new Date(bill.order_time) : new Date(bill.created_at);
  const title = bill.gst_applied && bill.restaurant?.gstin ? 'TAX INVOICE' : 'BILL';
  const mono = { fontFamily: "'Courier New', monospace" };
  const row = { display: 'flex', justifyContent: 'space-between', gap: 8 };
  const line = { borderTop: '1px dashed #000', margin: '6px 0' };
  return (
    <div id="bill-print" style={{ ...mono, background: '#fff', color: '#000', width: '80mm', maxWidth: '100%',
      padding: '10px 12px', fontSize: 12, lineHeight: 1.4, margin: '0 auto', boxShadow: '0 2px 12px rgba(0,0,0,.4)' }}>
      <style>{PRINT_CSS}</style>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontWeight: 700, fontSize: 15 }}>{bill.restaurant?.name}</div>
        {bill.restaurant?.address && <div>{bill.restaurant.address}</div>}
        {bill.restaurant?.phone && <div>Ph: {bill.restaurant.phone}</div>}
        {bill.restaurant?.gstin && <div>GSTIN: {bill.restaurant.gstin}</div>}
        <div style={{ fontWeight: 700, marginTop: 4 }}>{title}</div>
      </div>
      <div style={line} />
      <div style={row}><span>Bill: {bill.bill_number}</span><span>{when.toLocaleDateString('en-IN')}</span></div>
      <div style={row}><span>{bill.table ? `Table ${bill.table}` : 'Takeaway/Counter'}</span><span>{when.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div>
      {bill.customer?.name && bill.customer.name !== 'Guest' && <div>Customer: {bill.customer.name}</div>}
      <div style={line} />
      <div style={{ ...row, fontWeight: 700 }}><span style={{ flex: 1 }}>Item</span><span style={{ width: 28, textAlign: 'right' }}>Qty</span><span style={{ width: 56, textAlign: 'right' }}>Amt</span></div>
      {bill.items?.map((i, k) => (
        <div key={k} style={row}>
          <span style={{ flex: 1 }}>{i.name}</span>
          <span style={{ width: 28, textAlign: 'right' }}>{i.qty}</span>
          <span style={{ width: 56, textAlign: 'right' }}>{Number(i.amount).toFixed(2)}</span>
        </div>
      ))}
      <div style={line} />
      <div style={row}><span>Subtotal</span><span>{inr(bill.subtotal)}</span></div>
      {bill.discount > 0 && <div style={row}><span>Discount</span><span>-{inr(bill.discount)}</span></div>}
      {bill.gst_applied && (
        <>
          <div style={row}><span>Taxable value</span><span>{inr(bill.taxable_value)}</span></div>
          <div style={row}><span>CGST @{bill.gst_rate / 2}%</span><span>{inr(bill.cgst)}</span></div>
          <div style={row}><span>SGST @{bill.gst_rate / 2}%</span><span>{inr(bill.sgst)}</span></div>
        </>
      )}
      <div style={line} />
      <div style={{ ...row, fontWeight: 700, fontSize: 15 }}><span>TOTAL</span><span>{inr(bill.grand_total)}</span></div>
      {bill.gst_applied && <div style={{ textAlign: 'right', fontSize: 10 }}>({bill.tax_mode === 'inclusive' ? 'inclusive of GST' : 'GST added'})</div>}
      {bill.payment?.status === 'paid' && <div style={{ textAlign: 'center', marginTop: 4, fontWeight: 700 }}>*** PAID ***</div>}
      <div style={line} />
      <div style={{ textAlign: 'center' }}>{bill.footer || 'Thank you! Visit again.'}</div>
      <div style={{ textAlign: 'center', fontSize: 9, marginTop: 4 }}>Powered by MenuVia</div>
    </div>
  );
}

function waLink(bill) {
  const link = `${window.location.origin}/bill/${bill.share_token}`;
  const text = `Thank you for visiting ${bill.restaurant?.trade_name || bill.restaurant?.name}! 🙏\nYour bill ${bill.bill_number}: ${inr(bill.grand_total)}\nView / download: ${link}`;
  const digits = String(bill.customer?.phone || '').replace(/\D/g, '').slice(-10);
  return { link, url: `https://wa.me/${digits.length === 10 ? '91' + digits : ''}?text=${encodeURIComponent(text)}` };
}

/** Staff modal: creates the bill for an order (first time) and shows print/share actions. */
export function BillModal({ orderId, billId, onClose }) {
  const [bill, setBill] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    let alive = true;
    const req = billId ? api.get(`/bills/${billId}`) : api.post(`/bills/order/${orderId}`);
    req.then((r) => alive && setBill(r.data.data))
       .catch((e) => alive && setErr(e.response?.data?.message || 'Could not create the bill'));
    return () => { alive = false; };
  }, [orderId, billId]);

  const share = bill ? waLink(bill) : null;
  const copy = async () => { try { await navigator.clipboard.writeText(share.link); toast.success('Bill link copied'); } catch { toast.error('Copy failed'); } };

  return (
    <div className="fixed inset-0 z-[70] bg-black/80 flex items-start justify-center overflow-y-auto p-4" onClick={onClose}>
      <div className="w-full max-w-sm" onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center mb-3 print:hidden">
          <h3 className="text-white font-black">Bill</h3>
          <button onClick={onClose} className="text-white/50 hover:text-white text-xl w-8 h-8">✕</button>
        </div>
        {!bill && !err && <div className="h-64 bg-white/10 rounded-xl animate-pulse" />}
        {err && <div className="bg-red-500/15 border border-red-500/30 text-red-300 rounded-xl p-4 text-sm">{err}</div>}
        {bill && (
          <>
            <BillPaper bill={bill} />
            <div className="grid grid-cols-2 gap-2 mt-4">
              <button onClick={() => window.print()} className="bg-[#e94560] text-white font-bold py-3 rounded-xl text-sm">🖨 Print</button>
              <button onClick={() => window.print()} className="bg-white/10 text-white font-bold py-3 rounded-xl text-sm">📄 Save as PDF</button>
              <a href={share.url} target="_blank" rel="noreferrer" className="bg-green-600 text-white font-bold py-3 rounded-xl text-sm text-center">💬 WhatsApp</a>
              <button onClick={copy} className="bg-white/10 text-white font-bold py-3 rounded-xl text-sm">🔗 Copy link</button>
            </div>
            <p className="text-white/30 text-xs mt-3 text-center">
              Tip: in the print window choose “Save as PDF” as the printer to get a PDF file.
            </p>
          </>
        )}
      </div>
    </div>
  );
}