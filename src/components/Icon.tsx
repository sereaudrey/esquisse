const P: Record<string, string> = {
  sidebar: 'M3 5h18v14H3z M9 5v14',
  plus: 'M12 5v14 M5 12h14',
  send: 'M5 12h13 M13 6l6 6-6 6',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3z M5 11a7 7 0 0 0 14 0 M12 18v3',
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h4v16H7z M13 4h4v16h-4z',
  replay: 'M4 12a8 8 0 1 0 2.4-5.7 M4 4v5h5',
  back: 'M11 6l-6 6 6 6 M19 6l-6 6 6 6',
  forward: 'M13 6l6 6-6 6 M5 6l6 6-6 6',
  stop: 'M6 6h12v12H6z',
  speaker: 'M4 9h4l5-4v14l-5-4H4z M16 9a4 4 0 0 1 0 6 M18.5 6.5a8 8 0 0 1 0 11',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z M19.4 13a7.6 7.6 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.4 7.4 0 0 0-1.7-1L15 3.5h-4l-.4 2.5a7.4 7.4 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.6 7.6 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.4 7.4 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.4 7.4 0 0 0 1.7-1l2.4 1 2-3.4z',
  hand: 'M8 13V5.5a1.5 1.5 0 0 1 3 0V12 M11 11V4.5a1.5 1.5 0 0 1 3 0V12 M14 11V6.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.8-2.4L3 14.5a1.5 1.5 0 0 1 2.4-1.8L8 15',
  pen: 'M4 20l4-1 11-11-3-3L5 16z M14 7l3 3',
  marker: 'M9 15l-4 4h5l2-2 M9 15l7-11 4 3-7 11z M9 15l4 3',
  eraser: 'M8 20h12 M5 15l9-9 5 5-9 9H8z M10 10l5 5',
  undo: 'M9 14L4 9l5-5 M4 9h11a5 5 0 0 1 0 10h-3',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  close: 'M6 6l12 12 M18 6L6 18',
  edit: 'M4 20h4l11-11-4-4L4 16z',
  captions: 'M3 6h18v12H3z M7 12h4 M13 12h4 M7 15h10',
  page: 'M6 3h9l4 4v14H6z M15 3v4h4',
}

export function Icon({ name, size = 22 }: { name: keyof typeof P | string; size?: number }) {
  const fill = name === 'play' || name === 'pause' || name === 'stop'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={fill ? 1 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={P[name]} />
    </svg>
  )
}
