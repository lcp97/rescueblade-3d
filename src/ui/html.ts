/** Building blocks shared by the menu pages. */

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

/** A row of buttons; the first is the main one. */
export function buttons(list: [string, string][]): string {
  return `<div class="buttons">${list.map(([a, t], i) => `<button class="btn${i === 0 ? ' main' : ''}" data-action="${a}">${t}</button>`).join('')}</div>`;
}

/** The navy sheet with the livery stripe that every menu page is written on. */
export function sheet(head: string, body: string, foot: string): string {
  return `<div class="sheet"><header>${head}</header><div class="body">${body}</div><footer>${foot}</footer></div>`;
}
