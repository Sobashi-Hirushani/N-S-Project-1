import { useEffect, useRef } from 'react';

export default function ProductFilm({ clip, label }: { clip: string; label: string }) {
  const source = import.meta.env.BASE_URL + 'films/' + clip;
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    let visible = typeof IntersectionObserver === 'undefined';
    function syncPlayback() {
      if (visible && !document.hidden && !media.matches && !element?.ended) {
        void element?.play().catch(() => {
          // The poster is the fallback when browser policy prevents autoplay.
        });
      } else {
        element?.pause();
      }
    }
    const observer = visible ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting && entry.intersectionRatio >= .25;
      syncPlayback();
    }, { threshold: [.25] });
    observer?.observe(element);
    media.addEventListener('change', syncPlayback);
    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();
    return () => {
      observer?.disconnect();
      media.removeEventListener('change', syncPlayback);
      document.removeEventListener('visibilitychange', syncPlayback);
      element.pause();
    };
  }, []);

  return <div className="film-frame">
    <video ref={video} className="product-film" aria-label={label} playsInline muted preload="none"
      poster={source + '.webp'} width="720" height="400">
      <source src={source + '.mp4'} type="video/mp4" />
    </video>
  </div>;
}
