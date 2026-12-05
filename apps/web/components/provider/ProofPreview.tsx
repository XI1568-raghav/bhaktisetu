'use client';

import { useEffect, useState } from 'react';
import { Video } from 'lucide-react';
import { fetchProofUrl, isProofKey } from '../../lib/proof-video';

/**
 * A real preview of the uploaded proof. The booking screen used to show a grey
 * "Video preview" placeholder next to the link (payment QA). Private proofs are
 * stored as keys, so the signed URL is fetched on mount.
 */
export default function ProofPreview({
  bookingId,
  stored,
  token,
}: {
  bookingId: string;
  stored: string;
  token: string | null | undefined;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    if (isProofKey(stored)) {
      void fetchProofUrl(bookingId, token).then((u) => {
        if (!live) return;
        if (u) setSrc(u);
        else setFailed(true);
      });
    } else if (/\.(mp4|webm|mov)(\?|$)/i.test(stored)) {
      setSrc(stored);
    } else {
      // A YouTube or Drive link cannot play in a bare <video>; the link above opens it.
      setFailed(true);
    }
    return () => {
      live = false;
    };
  }, [bookingId, stored, token]);

  if (src && !failed) {
    return (
      <video
        src={src}
        controls
        preload="metadata"
        className="w-full rounded-xl bg-black aspect-video"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div className="bg-surface-100 rounded-xl aspect-video flex items-center justify-center">
      <div className="text-center">
        <Video className="w-10 h-10 text-surface-300 mx-auto mb-2" />
        <p className="text-xs text-surface-500">
          {failed ? 'Preview not available here. Use the link above.' : 'Loading preview…'}
        </p>
      </div>
    </div>
  );
}
