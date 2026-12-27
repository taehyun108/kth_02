import type { ReactNode } from "react";

/** 여행지 포스터. 외부 사진 대신 직접 그린 풍경이라 저작권·로딩 문제가 없다. */
export function Poster({ id, className = "" }: { id: string; className?: string }) {
  const s = SCENES[id] ?? SCENES.custom!;
  return (
    <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <rect width="320" height="200" fill={s.sky} />
      <circle cx={s.sun[0]} cy={s.sun[1]} r={s.sun[2]} fill={s.sunColor} />
      {s.art}
    </svg>
  );
}

interface Scene {
  sky: string;
  sun: [number, number, number];
  sunColor: string;
  art: ReactNode;
}

const SCENES: Record<string, Scene> = {
  // 도리이와 오사카성
  "osaka-kyoto": {
    sky: "#f6c9a8",
    sun: [232, 74, 34],
    sunColor: "#fbe9d2",
    art: (
      <>
        <path d="M0 150 60 112l52 30 62-44 70 46 76-34v90H0Z" fill="#7aa29a" />
        <g fill="#f7f3ea">
          <path d="M206 146h64v22h-64zM214 122h48v24h-48zM222 100h32v22h-32z" />
        </g>
        <g fill="#2f5a57">
          <path d="M196 148l12-10h60l12 10zM205 124l11-9h44l11 9zM214 102l24-18 24 18z" />
        </g>
        <path d="M190 168h96l8 32H182z" fill="#50706c" />
        <g fill="#c8402b">
          <path d="M28 84c36 8 84 8 120 0v12c-36 6-84 6-120 0zM40 110h96v9H40zM50 94h11v106H50zM115 94h11v106h-11z" />
        </g>
        <path d="M0 184h320v16H0z" fill="#234441" />
      </>
    ),
  },
  // 도쿄타워와 빌딩
  tokyo: {
    sky: "#1f3f5b",
    sun: [70, 52, 20],
    sunColor: "#f3e3bd",
    art: (
      <>
        <path d="M0 132h30v-26h26v40h22v-58h30v44h24v-20h26v88H0zM196 200v-72h26V94h30v40h20v-26h28v30h20v62z" fill="#335d7c" />
        <g fill="#e8563c">
          <path d="M172 34h4v26h-4zM170 58h8l5 44h-18zM163 102h22l10 40h-42zM150 142h48l17 58h-16c-3-24-12-36-25-36s-22 12-25 36h-16z" />
        </g>
        <path d="M160 102h28v6h-28zM148 140h52v7h-52z" fill="#fff4e4" />
        <g fill="#f3c969">
          <path d="M12 142h5v6h-5zM36 118h5v6h-5zM88 100h5v6h-5zM96 122h5v6h-5zM138 124h5v6h-5zM232 106h5v6h-5zM240 128h5v6h-5zM282 120h5v6h-5zM210 142h5v6h-5zM304 152h5v6h-5z" />
        </g>
        <path d="M0 188h320v12H0z" fill="#13293c" />
      </>
    ),
  },
  // 포장마차가 늘어선 강변
  fukuoka: {
    sky: "#22506a",
    sun: [252, 46, 18],
    sunColor: "#f6dfae",
    art: (
      <>
        <path d="M0 126h40V92h34v34h28V72h30v54h40V98h36v28h30V84h34v42h48v40H0z" fill="#2f6c85" />
        <path d="M0 160h320v40H0z" fill="#16384b" />
        <g>
          <path d="M22 122h78l8 18H14z" fill="#d9472f" />
          <path d="M22 140h78v34H22z" fill="#f4dcb0" />
          <path d="M122 122h78l8 18h-94z" fill="#f0a63c" />
          <path d="M122 140h78v34h-78z" fill="#f9e8c6" />
          <path d="M222 122h78l8 18h-94z" fill="#d9472f" />
          <path d="M222 140h78v34h-78z" fill="#f4dcb0" />
        </g>
        <g fill="#c93b26">
          <ellipse cx="34" cy="152" rx="6" ry="9" />
          <ellipse cx="88" cy="152" rx="6" ry="9" />
          <ellipse cx="134" cy="152" rx="6" ry="9" />
          <ellipse cx="188" cy="152" rx="6" ry="9" />
          <ellipse cx="234" cy="152" rx="6" ry="9" />
          <ellipse cx="288" cy="152" rx="6" ry="9" />
        </g>
        <path d="M0 174h320v5H0z" fill="#0f2938" />
        <path d="M36 188h40M140 192h44M240 187h42" stroke="#f0a63c" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  // 타이베이 101과 산
  taipei: {
    sky: "#a9d5cf",
    sun: [70, 62, 26],
    sunColor: "#fff3d6",
    art: (
      <>
        <path d="M0 148 54 104l46 34 66-56 72 58 40-24 42 30v54H0Z" fill="#5f9d8c" />
        <g fill="#1f5f66">
          <path d="M213 26h4v24h-4zM207 50h16v12h-16z" />
          <path d="M200 62h30l-4 16h-22zM198 78h34l-4 16h-26zM196 94h38l-4 16h-30zM194 110h42l-4 16h-34zM192 126h46l-4 16h-38zM194 142h42v44h-42z" />
        </g>
        <path d="M0 172h36v-18h30v18h30v-28h26v28h44v-14h22v42H0zM240 200v-40h28v14h22v-20h30v46z" fill="#33756f" />
        <path d="M54 172c20-3 34-12 42-24 8 12 22 21 42 24l-8 5v23H62v-23z" fill="#c8482f" />
        <path d="M76 180h40v20H76z" fill="#f5ddb4" />
      </>
    ),
  },
  // 용다리와 바다
  danang: {
    sky: "#f4d8a4",
    sun: [160, 88, 38],
    sunColor: "#ef8a4c",
    art: (
      <>
        <path d="M0 118 44 84l40 30 30-14 44 22h162v20H0Z" fill="#6f9f8d" />
        <path d="M0 136h320v64H0z" fill="#1f7f8c" />
        <path d="M20 148c22-52 58-52 80 0 20-44 52-44 74 0 20-40 50-42 72-6 10 14 24 10 30-8" fill="none" stroke="#f1b434" strokeWidth="11" strokeLinecap="round" />
        <path d="m270 128 26-14-6 14 14 4-16 10-20-2z" fill="#f1b434" />
        <path d="M0 148h320v9H0z" fill="#f7efe0" />
        <path d="M54 157h10v26H54zM132 157h10v26h-10zM210 157h10v26h-10z" fill="#d9cdb6" />
        <path d="M20 190h44M96 180h30M168 192h48M246 182h40" stroke="#7fc3c7" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  // 왓아룬
  bangkok: {
    sky: "#f2b48c",
    sun: [96, 84, 32],
    sunColor: "#fde7c4",
    art: (
      <>
        <g fill="#8a4a35">
          <path d="M197 22h6l5 50h-16zM188 72h24l8 40h-40zM176 112h48l12 34h-72zM158 146h84l10 26H148z" />
          <path d="M127 88h4l4 32h-12zM119 120h20l7 52h-34zM269 88h4l4 32h-12zM261 120h20l7 52h-34z" />
        </g>
        <g fill="#f4d58d">
          <path d="M190 72h20v5h-20zM178 112h44v5h-44zM162 146h76v5h-76zM117 120h24v4h-24zM259 120h24v4h-24z" />
        </g>
        <path d="M0 172h320v28H0z" fill="#2c6b73" />
        <path d="M0 172v-26c16-6 26-6 40 4 16-8 32-4 42 22z" fill="#4c7d5b" />
        <path d="M30 184h70c-4 8-10 10-18 10H48c-8 0-14-2-18-10z" fill="#5b2f22" />
        <path d="M46 184v-10h34v10z" fill="#d9472f" />
        <path d="M130 188h40M210 192h54" stroke="#8fc3c4" strokeWidth="3" strokeLinecap="round" />
      </>
    ),
  },
  // 에펠탑과 지붕
  paris: {
    sky: "#c5d4e6",
    sun: [244, 60, 24],
    sunColor: "#fdf1dc",
    art: (
      <>
        <path d="M0 160c60-20 110-22 170-10s110 4 150-8v58H0Z" fill="#8fb196" />
        <g fill="#4a4e63">
          <path d="M118 14h4v20h-4zM116 34h8l5 50h-18zM109 84h22l10 42h-42zM96 126h48l24 64h-22c-4-24-13-34-26-34s-22 10-26 34H72z" />
        </g>
        <path d="M106 82h28v6h-28zM93 124h54v7H93z" fill="#e8d9c2" />
        <g fill="#f3e6d2">
          <path d="M190 146h130v54H190z" />
        </g>
        <path d="M184 146l12-26h112l12 10v16z" fill="#5d6b86" />
        <g fill="#5d6b86">
          <path d="M202 156h10v18h-10zM224 156h10v18h-10zM246 156h10v18h-10zM268 156h10v18h-10zM290 156h10v18h-10z" />
        </g>
        <path d="M214 104h10v18h-10zM280 104h10v18h-10z" fill="#c8674a" />
        <path d="M0 188h320v12H0z" fill="#55795f" />
      </>
    ),
  },
  // 성산일출봉과 유채꽃
  jeju: {
    sky: "#f9d9b0",
    sun: [92, 92, 30],
    sunColor: "#f0774a",
    art: (
      <>
        <path d="M0 112h320v88H0z" fill="#3d93a4" />
        <path d="M132 134c10-34 20-52 34-60l10 6 12-8 14 7 14-8 12 7 14-5c16 10 28 30 40 61z" fill="#4d6b4c" />
        <path d="M166 74l10 6 12-8 14 7 14-8 12 7 14-5 8 10c-26 10-66 10-92 2z" fill="#6d8f62" />
        <path d="M0 146c60-18 120-20 180-10s100 8 140-4v68H0Z" fill="#e7b92f" />
        <path d="M0 166c70-14 150-10 200-2s84 4 120-4v40H0Z" fill="#cf9a1c" />
        <g fill="#33413e">
          <circle cx="20" cy="184" r="9" />
          <circle cx="38" cy="188" r="8" />
          <circle cx="55" cy="185" r="9" />
          <circle cx="73" cy="189" r="8" />
          <circle cx="91" cy="186" r="9" />
          <circle cx="110" cy="190" r="8" />
        </g>
      </>
    ),
  },
  // 직접 입력: 지구본 위 항로
  custom: {
    sky: "#d6e6e8",
    sun: [160, 150, 96],
    sunColor: "#0a5a66",
    art: (
      <>
        <g fill="none" stroke="#5fa3ac" strokeWidth="2">
          <ellipse cx="160" cy="150" rx="40" ry="96" />
          <path d="M66 130h188M80 98h160M64 162h192M160 54v146" />
        </g>
        <path d="M84 116C120 40 206 34 246 92" fill="none" stroke="#cc3c28" strokeWidth="4" strokeDasharray="2 9" strokeLinecap="round" />
        <circle cx="84" cy="116" r="7" fill="#cc3c28" />
        <circle cx="246" cy="92" r="7" fill="#cc3c28" />
      </>
    ),
  },
};
