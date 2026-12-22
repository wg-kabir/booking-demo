import type { FC } from "hono/jsx";

const spokes = (cx: number, cy: number) =>
  Array.from({ length: 9 }, (_, index) => {
    const angle = (index * Math.PI) / 9 + 0.12;
    const x = Math.cos(angle) * 96;
    const y = Math.sin(angle) * 96;
    const fix = (value: number) => value.toFixed(1);
    return `M${fix(cx - x)} ${fix(cy - y)}L${fix(cx + x)} ${fix(cy + y)}`;
  }).join("");

/**
 * A bike clamped in the repair stand. Each part is a group with a `data-part`, so a page can light
 * one up from CSS alone.
 */
export const Bike: FC = () => (
  <svg class="bike" viewBox="0 0 640 420" fill="none" aria-hidden="true" stroke-linecap="round">
    <g class="bike-stand" stroke-width="9">
      <path d="M44 398V74M44 84H232" />
      <path d="M8 404H128" stroke-width="12" />
      <path d="M232 66V104H262V66Z" stroke-width="6" class="bike-clamp" stroke-linejoin="round" />
    </g>
    <g data-part="wheel">
      <path d={spokes(176, 270)} stroke-width="1.5" />
      <path d={spokes(488, 270)} stroke-width="1.5" />
      <circle cx="176" cy="270" r="96" stroke-width="5" />
      <circle cx="488" cy="270" r="96" stroke-width="5" />
      <circle cx="488" cy="270" r="9" stroke-width="5" />
    </g>
    <g data-part="tyre" stroke-width="13">
      <circle cx="176" cy="270" r="107" />
      <circle cx="488" cy="270" r="107" />
    </g>
    <g data-part="whole">
      <g class="bike-frame" stroke-width="13" stroke-linejoin="round">
        <path d="M310 276L262 138L436 126L448 160Z" />
        <path d="M262 138L176 270H310" stroke-width="9" />
        <path d="M432 112L450 168C458 200 470 232 488 270" />
      </g>
      <g stroke-width="9">
        <path d="M262 138L247 92" />
        <path d="M212 84C232 78 262 82 290 84" stroke-width="14" />
        <path d="M432 112L427 92L462 86" />
        <path d="M462 86C500 84 502 128 466 126" />
      </g>
    </g>
    <g data-part="drivetrain">
      <circle cx="310" cy="276" r="31" stroke-width="7" />
      <circle cx="176" cy="270" r="15" stroke-width="7" />
      <path
        d="M176 254L308 244M178 286L306 308"
        stroke-width="4"
        stroke-dasharray="7 4"
        stroke-linecap="butt"
      />
      <path d="M310 276L334 332M322 334H350" stroke-width="8" />
    </g>
    <g data-part="brakes" stroke-width="8">
      <path d="M438 152L470 146L474 168" />
      <path d="M236 156L212 158L208 178" />
      <path d="M470 96C478 110 476 122 468 138" stroke-width="5" />
    </g>
  </svg>
);

/** The shop's mark: a bolt head given a quarter turn. */
export const Mark: FC = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true" fill="none">
    <circle cx="16" cy="16" r="13" stroke="currentColor" stroke-width="3" opacity="0.28" />
    <path d="M16 3a13 13 0 0 1 13 13" stroke="var(--orange)" stroke-width="5" />
    <path d="M16 9l6 3.5v7L16 23l-6-3.5v-7z" fill="currentColor" />
  </svg>
);
