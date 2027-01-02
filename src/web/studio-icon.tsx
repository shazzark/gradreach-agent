const paths: Record<string, string> = {
  '/workspace': 'M3 11 12 3l9 8v10h-7v-7h-4v7H3z',
  '/workspace?view=saved': 'M6 3h12v18l-6-4-6 4z',
  '/workspace?view=applications': 'M9 4H5v17h14V4h-4 M9 2h6v5H9z M8 14l3 3 5-6',
  '/leads': 'M4 3h13v6M4 3v18h11M8 8h5M8 12h2M19 15a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M18 18l4 4',
  '/confirmed-professors': 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M2 21a8 7 0 0 1 14-5 M16 19l2 2 4-5',
  '/programs': 'M2 8l10-5 10 5-10 5zM6 10v6q6 5 12 0v-6M22 8v9',
  '/profile': 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0M6 18q6-8 12 0',
  '/drafts': 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4M13 21h8',
  '/outreach': 'M2 10l20-8-8 20-3-9zM11 13 22 2',
  '/discovery': 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  '/inbox': 'M3 13l3-9h12l3 9v7H3zM3 13h5l2 3h4l2-3h5',
  '/admin': 'M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6',
  bell: 'M5 10a7 7 0 0 1 14 0q0 4 2 7H3q2-3 2-7M10 20q2 3 4 0',
  chat: 'M21 11a9 9 0 0 1-12 8L3 21l1-6A9 9 0 1 1 21 11M8 10h8M8 14h5',
  fold: 'M3 4h18v16H3zM9 4v16M16 9l-3 3 3 3',
  close: 'M6 6l12 12M18 6 6 18',
};
export function StudioIcon({ name }: { name: string }) {
  return <svg aria-hidden="true" width="20" height="20" className="shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" viewBox="0 0 24 24"><path d={paths[name]}/></svg>;
}
