'use client';

import { useEffect, useRef, useState } from 'react';
import { bottleUrl } from '../lib/format.js';

export default function ProductGallery({ product }) {
  const images = product.images || [];
  const multiple = images.length > 1;
  const [view, setView] = useState({ index: 0, previous: null, direction: 1, revision: 0 });
  const touch = useRef(null);
  const thumbs = useRef(null);
  useEffect(() => {
    const container = thumbs.current;
    const selected = container?.children[view.index];
    if (!selected) return;
    if (selected.offsetLeft < container.scrollLeft) container.scrollLeft = selected.offsetLeft;
    else if (selected.offsetLeft + selected.offsetWidth > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = selected.offsetLeft + selected.offsetWidth - container.clientWidth;
    }
  }, [view.index]);

  const show = (target, direction) => {
    setView(current => {
      const index = (target(current.index) + images.length) % images.length;
      if (index === current.index) return current;
      return { index, previous: current.index, direction: direction || (index > current.index ? 1 : -1), revision: current.revision + 1 };
    });
  };
  const move = direction => show(index => index + direction, direction);

  return (
    <div className="pdp-gal" data-reveal role="region" aria-label={`${product.title} image gallery`}
      onKeyDown={event => {
        if (!multiple || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault();
          move(event.key === 'ArrowRight' ? 1 : -1);
        }
      }}>
      <div className="pdp-main" tabIndex={multiple ? 0 : undefined} aria-label="Product images. Use Left and Right arrow keys to browse."
        onPointerMove={event => {
          if (event.pointerType === 'touch') return;
          const element = event.currentTarget, rect = element.getBoundingClientRect();
          element.style.setProperty('--zx', ((event.clientX - rect.left) / rect.width) * 100 + '%');
          element.style.setProperty('--zy', ((event.clientY - rect.top) / rect.height) * 100 + '%');
        }}
        onTouchStart={event => {
          touch.current = multiple && event.touches.length === 1 && !event.target.closest('button')
            ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          const start = touch.current;
          touch.current = null;
          if (!start || !event.changedTouches.length) return;
          const dx = event.changedTouches[0].clientX - start.x;
          const dy = event.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.25) move(dx < 0 ? 1 : -1);
        }}>
        {images.length ? images.map((url, index) => (
          <div key={`${index}-${view.revision}`} aria-hidden={index !== view.index}
            className={'pdp-slide' + (index === view.index ? ' on' : '') + (index === view.previous ? ' leaving' : '') + (view.revision ? ' animated' : '')}
            style={{ '--slide-from': `${view.direction * 100}%`, '--slide-to': `${view.direction * -100}%` }}>
            <img src={url} alt={`${product.title} — image ${index + 1} of ${images.length}`} draggable="false" />
          </div>
        )) : <div className="pdp-slide on"><div className="pdp-demo" style={{ '--bot': `url('${bottleUrl(product.handle)}')` }} /></div>}
        {multiple && <>
          <button type="button" className="pdp-arrow pdp-arrow-prev" aria-label="Previous product image" onClick={() => move(-1)}><span aria-hidden="true">‹</span></button>
          <button type="button" className="pdp-arrow pdp-arrow-next" aria-label="Next product image" onClick={() => move(1)}><span aria-hidden="true">›</span></button>
        </>}
      </div>
      <div className="pdp-thumbs" ref={thumbs} style={{ position: 'relative' }}>
        {images.map((url, index) => <button key={index} type="button" className={'pdp-th' + (index === view.index ? ' on' : '')}
          aria-label={`Show image ${index + 1}`} aria-current={index === view.index ? 'true' : undefined}
          onClick={() => show(() => index)}><img src={url} alt="" loading="lazy" /></button>)}
      </div>
      {multiple && <span className="pdp-gallery-status" role="status" aria-live="polite" aria-atomic="true">Image {view.index + 1} of {images.length}</span>}
    </div>
  );
}
