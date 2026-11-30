// Customer-facing bill (opened from the WhatsApp link). No login needed.
import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import api from '../services/api';
import { BillPaper } from '../components/admin/BillView';

export default function BillPublicPage() {
  const { token } = useParams();
  const [bill, setBill] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api.get(`/bills/public/${token}`).then((r) => setBill(r.data.data))
      .catch(() => setErr('This bill link is not valid.'));
  }, [token]);
  return (
    <div className="min-h-screen bg-[#0f0f0f] py-6 px-4">
      {!bill && !err && <div className="h-64 max-w-xs mx-auto bg-white/10 rounded-xl animate-pulse" />}
      {err && <p className="text-center text-white/50 mt-20">{err}</p>}
      {bill && (
        <div className="max-w-sm mx-auto">
          <BillPaper bill={bill} />
          <button onClick={() => window.print()} className="w-full mt-4 bg-[#e94560] text-white font-bold py-3 rounded-xl text-sm print:hidden">
            📄 Download / Print
          </button>
        </div>
      )}
    </div>
  );
}