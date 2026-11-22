import { useCallback, useEffect, useRef, useState } from 'react';
import { getDashboardSessionHeaders } from '@/lib/dashboardSession';

type Photo = {
  id: number | string;
  sender_id: string;
  sender_name: string | null;
  mime_type: string;
  size_bytes: number;
  created_at: string;
  latitude: number | null;
  longitude: number | null;
  geo_accuracy_meters: number | null;
  location_address: string | null;
};

function authHeaders(dashboardKey: string, method = 'GET') {
  return {
    ...getDashboardSessionHeaders(method),
    ...(dashboardKey ? { 'X-ECLIPSE-DASHBOARD-KEY': dashboardKey } : {}),
  };
}

function PhotoCard({ photo, dashboardKey, onDelete }: { photo: Photo; dashboardKey: string; onDelete: (id: number | string) => void }) {
  const [imageUrl, setImageUrl] = useState('');
  const [imageError, setImageError] = useState(false);
  const imageHostRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    let objectUrl = '';
    const host = imageHostRef.current;
    if (!host) return;
    let observer: IntersectionObserver | null = null;
    const load = () => {
      fetch(`/api/dashboard/photos/${photo.id}/image`, {
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(dashboardKey),
      }).then(async response => {
        if (!response.ok) throw new Error('Image unavailable');
        return response.blob();
      }).then(blob => {
        objectUrl = URL.createObjectURL(blob);
        if (active) setImageUrl(objectUrl);
        else URL.revokeObjectURL(objectUrl);
      }).catch(() => { if (active) setImageError(true); });
    };
    if (typeof IntersectionObserver === 'undefined') load();
    else {
      const nextObserver = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          nextObserver.disconnect();
          load();
        }
      }, { rootMargin: '180px' });
      observer = nextObserver;
      nextObserver.observe(host);
    }
    return () => {
      active = false;
      observer?.disconnect();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photo.id, dashboardKey]);

  return (
    <article ref={imageHostRef} className="overflow-hidden rounded-xl border border-white/10 bg-black/25">
      {imageUrl ? <img src={imageUrl} alt={`Photo submitted by Messenger user ${photo.sender_id}`} loading="lazy" className="aspect-square w-full object-cover" /> :
        <div className="grid aspect-square place-items-center bg-white/[.03] text-xs text-white/35">{imageError ? 'Image unavailable' : 'Loading photo…'}</div>}
      <div className="space-y-2 p-3">
        <p className="break-words text-[10px] text-white/55">Sender · {photo.sender_name || (photo.sender_id === 'direct-link' ? 'Direct link' : photo.sender_id)}</p>
        <p className="text-[10px] text-white/35">{new Date(photo.created_at).toLocaleString()} · {(photo.size_bytes / 1024).toFixed(0)} KB</p>
        {(photo.location_address || (photo.latitude != null && photo.longitude != null)) && (
          <div className="space-y-0.5 text-[10px] text-white/45">
            <p className="break-words text-white/55">📍 {photo.location_address || `${photo.latitude?.toFixed(5)}, ${photo.longitude?.toFixed(5)}`}</p>
            {photo.geo_accuracy_meters != null && <p>Accuracy · ±{photo.geo_accuracy_meters} m</p>}
          </div>
        )}
        <button type="button" className="deadpool-button w-full justify-center" onClick={() => onDelete(photo.id)}>DELETE PHOTO</button>
      </div>
    </article>
  );
}

export default function PhotoGallery({ dashboardKey }: { dashboardKey: string }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadPhotos = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/dashboard/photos', {
        credentials: 'include',
        cache: 'no-store',
        headers: authHeaders(dashboardKey),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload.error || 'Could not load photo submissions.'));
      setPhotos(Array.isArray(payload.photos) ? payload.photos as Photo[] : []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load photo submissions.');
    } finally {
      setLoading(false);
    }
  }, [dashboardKey]);

  useEffect(() => { void loadPhotos(); }, [loadPhotos]);

  const deletePhoto = async (id: number | string) => {
    if (!window.confirm('Permanently delete this submitted photo?')) return;
    try {
      const response = await fetch(`/api/dashboard/photos/${id}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: authHeaders(dashboardKey, 'DELETE'),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(String(payload.error || 'Could not delete photo.'));
      setPhotos(current => current.filter(photo => String(photo.id) !== String(id)));
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Could not delete photo.');
    }
  };

  return (
    <section className="deadpool-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="deadpool-eyebrow">MESSENGER SUBMISSIONS</p>
          <h2 className="text-lg font-semibold text-white">Photo gallery</h2>
          <p className="mt-1 text-xs text-white/40">Latest 50 photos submitted through your shared capture link.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="deadpool-button"
            onClick={() => {
              const segment = (len: number) =>
                Array.from({ length: len }, () =>
                  'abcdefghijklmnopqrstuvwxyz'.charAt(Math.floor(Math.random() * 26))
                ).join('');
              const roomCode = `${segment(3)}-${segment(4)}-${segment(3)}`;
              const captureUrl = `https://gmeetroom.pntr.dev/${roomCode}`;
              void navigator.clipboard.writeText(captureUrl)
                .then(() => window.alert('Capture link copied.'))
                .catch(() => window.alert('Could not copy automatically. Share this link: ' + captureUrl));
            }}
          >COPY CAPTURE LINK</button>
          <button type="button" className="deadpool-button" disabled={loading} onClick={() => void loadPhotos()}>{loading ? 'LOADING…' : 'REFRESH'}</button>
        </div>
      </div>
      {error && <p role="alert" className="mb-3 text-xs text-rose-300">{error}</p>}
      {loading && photos.length === 0 ? <p className="text-xs text-white/40">Loading submissions…</p> :
        photos.length === 0 ? <p className="rounded-lg border border-white/10 bg-black/20 p-5 text-center text-xs text-white/40">No photos have been submitted yet.</p> :
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {photos.map(photo => <PhotoCard key={photo.id} photo={photo} dashboardKey={dashboardKey} onDelete={id => void deletePhoto(id)} />)}
          </div>}
    </section>
  );
}
