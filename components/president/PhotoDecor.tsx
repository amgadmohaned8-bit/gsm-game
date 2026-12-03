/** The office: a photograph of it, with the president seated in his chair and his hands on the desk. */
export default function PhotoDecor() {
  return (
    <div className="ph-room" aria-hidden="true">
      <div className="ph-scene">
        <img className="ph-bg" src="/images/president-office.webp" alt="" draggable={false} />
        <div className="ph-clip">
          <div className="ph-shadow" />
          <div className="ph-fig">
            <div className="ph-body" />
            <div className="ph-headgrp">
              <div className="ph-mouth" />
              <div className="ph-jaw" />
              <div className="ph-head" />
            </div>
          </div>
        </div>
        <img className="ph-hand ph-hl" src="/images/president-hl.webp" alt="" draggable={false} />
        <img className="ph-hand ph-hr" src="/images/president-hr.webp" alt="" draggable={false} />
        <div className="ph-glow" />
      </div>
      <div className="ph-vig" />
    </div>
  );
}
