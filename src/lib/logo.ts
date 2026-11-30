/**
 * PIT logo geometry as plain SVG markup. Used by the React <Logo/> component,
 * the favicon and the PNG export, so the mark is identical everywhere.
 * The wordmark is drawn with geometric paths (not a font) for exact rendering.
 */
import { BRAND } from "./timeline/theme";

export const LOGO_VIEWBOX = { width: 150, height: 48 };

/** Timeline symbol: starts vertical, turns right at the bottom; circular nodes connected by a line. */
export function symbolMarkup(): string {
  return [
    `<path d="M8 7 V30 Q8 42 20 42 H42" fill="none" stroke="${BRAND.blue}" stroke-width="3" stroke-linecap="round"/>`,
    `<circle cx="8" cy="7" r="5.5" fill="${BRAND.navy}"/>`,
    `<circle cx="8" cy="24" r="4.5" fill="${BRAND.blue}"/>`,
    `<circle cx="25" cy="42" r="4.5" fill="${BRAND.lightBlue}"/>`,
    `<circle cx="42" cy="42" r="4.5" fill="${BRAND.white}" stroke="${BRAND.amber}" stroke-width="3"/>`,
  ].join("");
}

/** Geometric "PIT." wordmark, cap height 36, origin top-left. */
export function wordmarkMarkup(color: string = BRAND.navy, dotColor: string = BRAND.blue): string {
  return [
    // P
    `<path fill="${color}" fill-rule="evenodd" d="M0 0 H16 A11.5 11.5 0 0 1 16 23 H8.5 V36 H0 Z M8.5 7.5 V15.5 H16 A4 4 0 0 0 16 7.5 Z"/>`,
    // I
    `<rect x="33" y="0" width="8.5" height="36" fill="${color}"/>`,
    // T
    `<rect x="48" y="0" width="28" height="8" fill="${color}"/>`,
    `<rect x="57.75" y="0" width="8.5" height="36" fill="${color}"/>`,
    // brand dot
    `<rect x="81" y="27.5" width="8.5" height="8.5" fill="${dotColor}"/>`,
  ].join("");
}

/** Complete logo in a 150×48 coordinate space. */
export function logoMarkup(opts: { wordColor?: string } = {}): string {
  return `<g>${symbolMarkup()}</g><g transform="translate(56 6)">${wordmarkMarkup(opts.wordColor)}</g>`;
}

export function faviconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 54 54"><rect x="-2" y="-2" width="54" height="54" rx="10" fill="${BRAND.white}"/>${symbolMarkup()}</svg>`;
}
