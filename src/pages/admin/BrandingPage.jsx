// Admin → Storefront: restaurant logo + customer-menu options (top-seller recommendations).
import { useRef, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '../../services/api';
import toast from 'react-hot-toast';

async function uploadLogo(file) {
  const cloud = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
  const preset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;
  if (!cloud || !preset) throw new Error('Image upload is not configured yet');
  if (file.size > 5 * 1024 * 1024) throw new Error('Please choose an image under 5 MB');
  const fd = new FormData();
  fd.append('file', file);
  fd.append('upload_preset', preset);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: 'POST', body: fd });
  if (!res.ok) throw new Error('Upload failed — please try again');
  const data = await res.json();
  return data.secure_url.replace('/upload/', '/upload/w_400,h_400,c_fill,q_auto,f_auto/');
}

export default function BrandingPage() {
  const qc = useQueryClient();
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  const { data: profile } = useQuery({ queryKey: ['rest-profile'], queryFn: () => api.get('/restaurant/profile').then(r => r.data.data) });
  const { data: sf } = useQuery({ queryKey: ['storefront-settings'], queryFn: () => api.get('/storefront/settings').then(r => r.data.data) });

  const saveLogo = useMutation({
    mutationFn: (url) => api.put('/storefront/logo', { logo_url: url }),
    onSuccess: () => { toast.success('Logo updated'); qc.invalidateQueries(['rest-profile']); qc.invalidateQueries(['storefront-settings']); },
    onError: (e) => toast.error(e.response?.data?.message || 'Could not save the logo'),
  });
  const saveRecs = useMutation({
    mutationFn: (v) => api.put('/storefront/settings', { show_recommendations: v }),
    onSuccess: () => { toast.success('Saved'); qc.invalidateQueries(['storefront-settings']); },
    onError: () => toast.error('Could not save'),
  });

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { saveLogo.mutate(await uploadLogo(file)); }
    catch (err) { toast.error(err.message); }
    finally { setBusy(false); }
  }

  const logo = profile?.logo_url || sf?.logo_url;
  const slug = profile?.slug;

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-5">
      <h1 className="text-2xl font-black text-white">Storefront</h1>

      <div className="bg-white/5 border border-white/5 rounded-2xl p-5">
        <h2 className="text-white font-bold mb-1">Restaurant logo</h2>
        <p className="text-white/40 text-xs mb-4">Shown at the top of your customer menu and on order tracking. Square images look best.</p>
        <div className="flex items-center gap-4">
          <div className="w-24 h-24 rounded-3xl p-[3px] bg-gradient-to-br from-[#e94560] to-[#ff9a8b]">
            {logo
              ? <img src={logo} alt="logo" className="w-full h-full rounded-[21px] object-cover bg-[#111]" />
              : <div className="w-full h-full rounded-[21px] bg-[#111] flex items-center justify-center text-4xl font-black text-[#e94560]">{profile?.name?.[0]?.toUpperCase() || '?'}</div>}
          </div>
          <div className="space-y-2">
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
            <button onClick={() => fileRef.current?.click()} disabled={busy}
              className="bg-[#e94560] text-white font-bold px-5 py-2.5 rounded-xl text-sm disabled:opacity-50">
              {busy ? 'Uploading…' : logo ? 'Change logo' : 'Upload logo'}
            </button>
            {logo && <p className="text-white/30 text-xs">Tip: refresh your menu page to see it.</p>}
          </div>
        </div>
      </div>

      <div className="bg-white/5 border border-white/5 rounded-2xl p-5">
        <label className="flex items-start justify-between gap-4 cursor-pointer">
          <div>
            <div className="text-white font-bold">🔥 Recommend top-selling items</div>
            <p className="text-white/40 text-xs mt-1">
              Adds a “Most loved here” row at the top of your menu with your best sellers of the last 30 days.
              It fills in automatically once you have sales, and hides itself when there is nothing to show.
            </p>
          </div>
          <input type="checkbox" className="w-5 h-5 accent-[#e94560] mt-1 flex-shrink-0"
            checked={!!sf?.show_recommendations} disabled={!sf || saveRecs.isPending}
            onChange={(e) => saveRecs.mutate(e.target.checked)} />
        </label>
      </div>

      {slug && (
        <a href={`/menu/${slug}`} target="_blank" rel="noreferrer"
          className="block text-center bg-white/10 hover:bg-white/15 text-white font-bold py-3 rounded-xl text-sm">
          👁 Preview customer menu
        </a>
      )}
    </div>
  );
}