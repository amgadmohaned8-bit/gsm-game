/** The office around the photo president: a photograph of the office, with the president seated in his chair. */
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
        <div className="ph-glow" />
      </div>
      <div className="ph-vig" />
    </div>
  );
}
