/**
 * The icons of the HUD and the menus: one small set, drawn on a 24-unit grid
 * in solid shapes so they stay readable at 16 px over a bright sky. They live
 * in a hidden SVG sprite; `icon()` and the markup in index.html point into it.
 */
const SHAPES = {
  fuel: '<path fill-rule="evenodd" d="M4 4a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v7h1a2 2 0 0 1 2 2v4a1 1 0 0 0 2 0v-7l-3-3 1.5-1.5L22 9v8a3 3 0 0 1-6 0v-4h-1v9H4zm2.5.5v5h6v-5z"/>',
  damage: '<path fill-rule="evenodd" d="M12 1.5l9 3v7c0 5.200-3.700 9.400-9 11-5.300-1.600-9-5.800-9-11v-7zm1.500 4.500L8 13h3.200L10 18.500l6-7.500h-3.500z"/>',
  clock: '<path fill-rule="evenodd" d="M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm-1.300 4v6.600l4.600 2.700 1.300-2.200-3.300-1.900V6z"/>',
  buoy: '<path d="M10.500 2h3v1.700c3.200.7 5 3.200 5 6.300v5l2 3v1h-17v-1l2-3v-5c0-3.100 1.800-5.600 5-6.300zM9.500 20h5a2.500 2.500 0 0 1-5 0z"/>',
  pad: '<path fill-rule="evenodd" d="M12 1.500a10.500 10.500 0 1 1 0 21 10.500 10.500 0 0 1 0-21zM7.500 6.500v11h2.800v-4.200h3.400v4.200h2.800v-11h-2.800v4.200h-3.400V6.500z"/>',
  pickup: '<path fill-rule="evenodd" d="M6 4h12a4 4 0 0 1 4 4v3h-7.500V9.500h-5V11H2V8a4 4 0 0 1 4-4zM2 13h7.500v2h5v-2H22v7H2z"/>',
  fire: '<path fill-rule="evenodd" d="M13 1.500c.6 4 6.500 6.500 6.500 13A7.500 7.500 0 0 1 12 22.500a7.500 7.500 0 0 1-7.500-8c0-3.200 1.700-5 3-7 .8 1.300 1.200 2 1.700 3.300C11.500 8.500 12.800 5.500 13 1.500zM12 12.500c-.6 2-2.500 2.800-2.500 5A2.500 2.500 0 0 0 12 20a2.500 2.500 0 0 0 2.500-2.500c0-2.200-1.900-3-2.500-5z"/>',
  rod: '<path d="M9 1.500h6V5H9zM9 6.500h6v3H9zM9 11h6v3H9zM9 15.500h6V19H9zM6 20.500h12v2H6z"/>',
  missile: '<path d="M21.500 2.500c-5 0-9 1.500-12 5L4.500 8 2 11l4.500 1 5.500 5.500 1 4.500 3-2.500.5-5c3.500-3 5-7 5-12zM5.500 15L2.500 21.500 9 18.500z"/>',
  person: '<path d="M12 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM4 21c0-6 3-9.500 8-9.500s8 3.500 8 9.500z"/>',
  warhead: '<path d="M12 9.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5zM8 12H1.500A10.500 10.500 0 0 1 6.800 2.900L10 8.500A4 4 0 0 0 8 12zM14 8.500l3.200-5.600A10.500 10.500 0 0 1 22.500 12H16a4 4 0 0 0-2-3.500zM10 15.500a4 4 0 0 0 4 0l3.200 5.600a10.500 10.500 0 0 1-10.400 0z"/>',
  mast: '<path d="M10.900 9.500h2.200L17.500 22h-2.700l-.9-2.600h-3.800L9.200 22H6.500zM12 11.800l-1.100 5.100h2.200zM12 4.500A2.500 2.500 0 0 1 14 8.600h-4a2.500 2.500 0 0 1 2-4.100zM6.300 1.700l1.600 1.500a6 6 0 0 0 0 7.600l-1.600 1.500a8.200 8.200 0 0 1 0-10.600zM17.700 1.700a8.200 8.200 0 0 1 0 10.600l-1.600-1.500a6 6 0 0 0 0-7.600z"/>',
  home: '<path d="M12 2.500L23 12h-3v9.500h-5.500V15h-5v6.500H4V12H1z"/>',
  tasks: '<path d="M3 3h18v18H3zm4.200 8.200l-1.700 1.900 4.700 4.400 8.300-9-1.900-1.800-6.500 7z" fill-rule="evenodd"/>',
  cabin: '<path d="M5 2h6v11h8v3H8a3 3 0 0 1-3-3zM5 18h15v3.500H5z"/>',
  lock: '<path fill-rule="evenodd" d="M12 1.500A5.500 5.500 0 0 1 17.500 7v3H20v12H4V10h2.500V7A5.500 5.500 0 0 1 12 1.500zm0 2.800A2.700 2.700 0 0 0 9.300 7v3h5.400V7A2.700 2.700 0 0 0 12 4.300z"/>',
  check: '<path d="M3 12.500l3-3 4 4L18.500 4.500l3 3L10 19.500z"/>',
  camera: '<path fill-rule="evenodd" d="M8 4h8l1.500 3H22v13H2V7h4.500zm4 4.500a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 2.500a2.500 2.500 0 1 1 0 5 2.500 2.500 0 0 1 0-5z"/>',
  pause: '<path d="M5 3.500h5v17H5zM14 3.500h5v17h-5z"/>',
  winch: '<path d="M10.700 1.500h2.600v7.100a3 3 0 0 1 .7 5v.9c2 .3 3 1.500 3 3a4.900 4.900 0 0 1-9.800.500h2.700a2.200 2.200 0 1 0 2.200-2.200h-1.400v-2.200a3 3 0 0 1 0-5z"/>',
  brake: '<path fill-rule="evenodd" d="M7.600 1.500h8.800l6.100 6.100v8.800l-6.100 6.100H7.600l-6.100-6.100V7.600zM7 7v10h3.700V7zm6.300 0v10H17V7z"/>',
  arrow: '<path d="M12 2l8.500 19L12 16.800 3.500 21z"/>',
  wind: '<path d="M22 12L10 19v-4.500H2v-5h8V5z"/>',
  chest: '<path fill-rule="evenodd" d="M7 3h10a5 5 0 0 1 5 5v3h-7.5V9.500h-5V11H2V8a5 5 0 0 1 5-5zM2 12.500h7.500v3h5v-3H22V21H2zM11 11h2v3h-2z"/>',
  engine: '<path fill-rule="evenodd" d="M12 2l11 19.500H1zm-1.500 7v6.500h3V9zm0 8v2.500h3V17z"/>',
  crate: '<path fill-rule="evenodd" d="M2 3h20v18H2zm3 3v2.200L8.2 6zm5.7 0L5 11.300V18h.600L19 6.700V6zM19 9.800L8.9 18H19zM5 14.300V11z"/>',
  gate: '<path d="M5 2.500h2.200v2.300l4.3 1.7-4.3 1.700V15h1.300l1.5 4H2.200l1.5-4H5zM16.8 2.500H19v2.300V15h1.300l1.5 4H14l1.5-4h1.300V8.200l-4.3-1.7 4.3-1.700zM1.5 20h21v2h-21z"/>',
  coconut: '<path fill-rule="evenodd" d="M12 2.500a9.7 9.7 0 1 1 0 19.4 9.7 9.7 0 0 1 0-19.400zM9.3 6.200a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.200zm5.4 0a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.200zM12 10.400a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.200z"/>',
  ufo: '<path d="M12 3a5.8 5.8 0 0 1 5.8 5.600c3 .7 4.9 1.9 4.9 3.4 0 2.5-4.8 4.4-10.7 4.400S1.3 14.5 1.3 12c0-1.5 1.9-2.7 4.9-3.400A5.8 5.8 0 0 1 12 3zM5 17l2.5.800L6 21.500H3.500zM11 18.200h2V22h-2zM19 17l1.5 4.500H18l-1.5-3.700z"/>',
  monster: '<path fill-rule="evenodd" d="M3 21.500V10l2.5-6.500L8 6.5 12 2l4 4.5 2.5-3L21 10v11.500h-2.600v-3.300l-2.1 3.3-2.1-3.3-2.2 3.3-2.2-3.3-2.1 3.3-2.1-3.300v3.300zM8 9.500a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.800zm8 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.800z"/>',
  film: '<path fill-rule="evenodd" d="M2 4h20v16H2zm2 2v2.500h2.500V6zm0 4.800v2.400h2.500v-2.400zm0 4.700V18h2.500v-2.500zM17.5 6v2.500H20V6zm0 4.800v2.400H20v-2.400zm0 4.700V18H20v-2.500zM8.5 6v12h7V6z"/>',
  star: '<path d="M12 1.500l3.2 7 7.6.900-5.6 5.2 1.5 7.500L12 18.300l-6.7 3.8 1.5-7.500L1.2 9.400l7.6-.900z"/>',
  cross: '<path fill-rule="evenodd" d="M12 1.500a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zM9.8 5.500v4.300H5.500v4.400h4.300v4.300h4.400v-4.300h4.300V9.800h-4.300V5.500z"/>',
  radio: '<path fill-rule="evenodd" d="M15.5 1.500H18V7h1v15.500H5V7h10.500zM7.5 9.500v3.500h9V9.500zm0 6v1.700h9v-1.700zm0 3.200v1.700h9v-1.700z"/>',
  throttle: '<path fill-rule="evenodd" d="M12 3a10.5 10.5 0 0 1 8.7 16.400h-3.300a7.7 7.7 0 1 0-10.8 0H3.300A10.5 10.5 0 0 1 12 3zm5 5.500L14 15a2.3 2.3 0 1 1-2.5-2.300z"/>',
  coin: '<path fill-rule="evenodd" d="M12 1.500a10.5 10.5 0 1 1 0 21 10.5 10.5 0 0 1 0-21zM10.800 4.500v1.600C8.700 6.500 7.400 7.900 7.400 9.700c0 3.700 6.200 3 6.200 4.700 0 .7-.7 1.100-1.700 1.100-1.200 0-2.300-.5-3.200-1.300l-1.500 2c.9.9 2.200 1.500 3.600 1.700v1.600h2.400v-1.600c2.200-.4 3.500-1.800 3.500-3.700 0-3.900-6.200-3.200-6.200-4.800 0-.6.6-1 1.500-1 1 0 1.900.4 2.700 1l1.400-2c-.8-.7-1.800-1.100-2.900-1.300V4.500z"/>',
  calendar: '<path fill-rule="evenodd" d="M6 1.500h2.800V4h6.400V1.500H18V4h3.500v18h-19V4H6zM5.2 9.500v9.800h13.600V9.500zM12 10.600l1.2 2.6 2.8.3-2.1 1.9.6 2.8-2.5-1.4-2.5 1.4.6-2.800L8 13.500l2.8-.3z"/>',
} as const;

export type IconName = keyof typeof SHAPES;

/** Puts the sprite in the page, once, before anything refers to it. */
export function installIcons(): void {
  const holder = document.createElement('div');
  holder.hidden = true;
  holder.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${Object.entries(SHAPES)
    .map(([name, path]) => `<symbol id="i-${name}" viewBox="0 0 24 24">${path}</symbol>`)
    .join('')}</svg>`;
  document.body.prepend(holder);
}

export function icon(name: IconName): string {
  return `<svg class="i" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}

/** A medal on its ribbon; the colours come from the class (see .medal in style.css). */
export function medalIcon(medal: 'gold' | 'silver' | 'bronze'): string {
  return `<svg class="medal ${medal}" viewBox="0 0 48 64" role="img" aria-label="${medal} medal">
    <path class="ribbon" d="M8 0h12l8 26H16z"/><path class="ribbon-2" d="M40 0H28l-8 26h12z"/>
    <circle class="rim" cx="24" cy="42" r="20"/><circle class="face" cx="24" cy="42" r="15.5"/>
    <path class="star" d="M24 31l3.3 7 7.7 1-5.6 5.3 1.4 7.7-6.8-3.7-6.8 3.7 1.4-7.700L13 39l7.7-1z"/></svg>`;
}
