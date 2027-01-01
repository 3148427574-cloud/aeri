const icons = {
  swap: "M3 7h17l-4-4M21 17H4l4 4",
  home: "M3 11 12 3l9 8v9a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z",
  shirt: "M8 3a4 4 0 0 0 8 0l6 3-2 5-3-1v10a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V10l-3 1-2-5Z",
  paw: "M6.5 13.5Q12 5 17.5 13.5C22 20 17 22 14 20.5Q12 19.5 10 20.5C7 22 2 20 6.5 13.5ZM5.5 9c0 3-3.5 3-3.5 0s3.5-3 3.5 0ZM11 5c0 3.5-3.6 3.5-3.6 0S11 1.5 11 5Zm5.7 0c0 3.5-3.6 3.5-3.6 0s3.6-3.5 3.6 0ZM22 9c0 3-3.5 3-3.5 0s3.5-3 3.5 0Z",
  heart: "M12 21 4 13C-2 6 6 0 12 6.5 18 0 26 6 20 13Z",
  chat: "M21 11.5a9 9 0 0 1-13 8L3 21l1.4-4.8A9 9 0 1 1 21 11.5ZM8 11.5h.1m3.9 0h.1m3.9 0h.1",
  sound: "M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4",
  memory: "M12 6Q7 3 2.5 5v14q5-2 9.5 1 4.5-3 9.5-1V5Q17 3 12 6v14",
  water: "M12 2c-2 4-7 8-7 12a7 7 0 0 0 14 0c0-4-5-8-7-12ZM9 14a3 3 0 0 0 3 3",
  chip: "M7 5h10q2 0 2 2v10q0 2-2 2H7q-2 0-2-2V7q0-2 2-2ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3M9 9h6v6H9Z",
  gear: "m10 2-.6 2.4-2.2 1.3-2.5-.6-2 3.6 1.8 1.8v3L2.7 15.3l2 3.6 2.5-.6 2.2 1.3L10 22h4l.6-2.4 2.2-1.3 2.5.6 2-3.6-1.8-1.8v-3l1.8-1.8-2-3.6-2.5.6-2.2-1.3L14 2ZM15.4 12a3.4 3.4 0 1 1-6.8 0 3.4 3.4 0 1 1 6.8 0",
  reset: "M3 10a9 9 0 1 1 1.6 7M3 4v6h6",
  right: "m9 5 7 7-7 7",
  left: "m15 5-7 7 7 7",
  sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5",
  moon: "M21 13a9 9 0 0 1-10-10A9.2 9.2 0 1 0 21 13Z",
  copy: "M9 9h11v12H9zM15 6V3H4v12h2",
  search: "M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3",
  check: "m4.8 12.4 4.5 4.5 10-10",
  plus: "M12 4v16M4 12h16",
  edit: "m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20l-5 1ZM14 6l4 4",
  size: "M14 4h6v6m0-6-6 6M4 14v6h6m-6 0 6-6",
  opacity: "M21 12a9 9 0 1 0-18 0 9 9 0 0 0 18 0ZM12 3v18m0-12 4-4m-4 9 7-7m-7 12 9-9m-5 10 4-4",
  palette: "M21 11c0 7-8 1-7 6 2 6-11 5-11-5a9 9 0 0 1 18-1ZM7.5 12h.3M10 8h.3m4 .3h.3m2.4 3h.3",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 0-6 0 3 3 0 0 0 6 0",
  hide: "M3 3l18 18M9 5.8Q16 3 22 12l-3 3.8M5 8l-3 4q6 9 13 6",
  user: "M8 7a4 4 0 1 0 8 0 4 4 0 0 0-8 0ZM4 21c0-9 16-9 16 0",
  menu: "M3 6h18M3 12h18M3 18h18",
  close: "m5 5 14 14M5 19 19 5",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4",
  remove: "M3 6h18M6 6l1 15h10l1-15M10 10v7m4-7v7M9 6V3h6v3",
  cloud: "M7 18a5 5 0 0 1-1-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8m-9-4 3 3 5-6",
};
export type IconName = keyof typeof icons;

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={icons[name]} />
    </svg>
  );
}
