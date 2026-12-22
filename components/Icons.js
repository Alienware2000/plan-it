// The app's small set of icons, drawn as inline SVG so there is nothing to load.

function Icon({ size = 20, children, fill = "none", ...rest }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {children}
    </svg>
  );
}

export const HeartIcon = ({ filled, ...p }) => (
  <Icon fill={filled ? "currentColor" : "none"} {...p}>
    <path d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z" />
  </Icon>
);
export const CloseIcon = (p) => <Icon {...p}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const SendIcon = (p) => <Icon {...p}><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5" /></Icon>;
export const ImageIcon = (p) => (
  <Icon {...p}><rect x="3.5" y="4.5" width="17" height="15" rx="3" /><circle cx="9" cy="10" r="1.6" /><path d="M20.5 15.5l-4.5-4.5-8 8" /></Icon>
);
export const ListIcon = (p) => <Icon {...p}><path d="M8 7h12M8 12h12M8 17h12M4 7h.01M4 12h.01M4 17h.01" /></Icon>;
export const LinkIcon = (p) => <Icon {...p}><path d="M9 15l6-6M10.5 6.5l1-1a4.2 4.2 0 0 1 6 6l-1 1M13.5 17.5l-1 1a4.2 4.2 0 0 1-6-6l1-1" /></Icon>;
export const ChatIcon = (p) => <Icon {...p}><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4A2.5 2.5 0 0 1 4 13.5z" /></Icon>;
export const GridIcon = (p) => <Icon {...p}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></Icon>;
export const PinIcon = (p) => <Icon {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" /><circle cx="12" cy="10" r="2.3" /></Icon>;
export const ClockIcon = (p) => <Icon {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></Icon>;
export const TagIcon = (p) => <Icon {...p}><path d="M12.6 3.8H19a1.2 1.2 0 0 1 1.2 1.2v6.4l-8.4 8.4a1.7 1.7 0 0 1-2.4 0l-5.2-5.2a1.7 1.7 0 0 1 0-2.4z" /><circle cx="15.8" cy="8.2" r="1.2" /></Icon>;
export const UndoIcon = (p) => <Icon {...p}><path d="M8 5L4 9l4 4M4 9h10a6 6 0 0 1 0 12h-3" /></Icon>;
export const CheckIcon = (p) => <Icon {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></Icon>;
export const CalendarIcon = (p) => <Icon {...p}><rect x="4" y="5.5" width="16" height="14.5" rx="3" /><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4" /></Icon>;
export const PlayIcon = (p) => <Icon fill="currentColor" {...p}><path d="M8 5.5v13l10.5-6.5z" /></Icon>;
export const StopIcon = (p) => <Icon fill="currentColor" {...p}><rect x="6.5" y="6.5" width="11" height="11" rx="2" /></Icon>;

// ---------- icons for the plan, people and export ----------
// (If you need one that is not here, draw it in your own component file
// with the same 24 by 24 grid and 2px rounded lines.)

export const PlusIcon = (p) => <Icon {...p}><path d="M12 5v14M5 12h14" /></Icon>;
export const EditIcon = (p) => <Icon {...p}><path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" /><path d="M13.5 7.5l3 3" /></Icon>;
export const CopyIcon = (p) => <Icon {...p}><rect x="8.5" y="8.5" width="11" height="11" rx="2.5" /><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5" /></Icon>;
export const TrashIcon = (p) => <Icon {...p}><path d="M5 7h14M10 7V4.5h4V7M7 7l.8 11a2 2 0 0 0 2 1.9h4.4a2 2 0 0 0 2-1.9L17 7" /></Icon>;
export const LockIcon = (p) => <Icon {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" /></Icon>;
export const UnlockIcon = (p) => <Icon {...p}><rect x="5" y="10.5" width="14" height="9.5" rx="2.5" /><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7" /></Icon>;
export const PeopleIcon = (p) => <Icon {...p}><circle cx="9" cy="8.5" r="3.2" /><path d="M3 19.5c.5-3.2 2.9-5 6-5s5.5 1.8 6 5" /><path d="M15.5 5.6a3.2 3.2 0 0 1 0 5.8M17.5 14.8c1.9.6 3.1 2.2 3.5 4.7" /></Icon>;
export const EyeIcon = (p) => <Icon {...p}><path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></Icon>;
export const BellIcon = (p) => <Icon {...p}><path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></Icon>;
export const ExportIcon = (p) => <Icon {...p}><path d="M12 15V4M7.5 8.5L12 4l4.5 4.5" /><path d="M5 14v3.5A2.5 2.5 0 0 0 7.5 20h9a2.5 2.5 0 0 0 2.5-2.5V14" /></Icon>;
export const DownloadIcon = (p) => <Icon {...p}><path d="M12 4v11M7.5 10.5L12 15l4.5-4.5" /><path d="M5 19.5h14" /></Icon>;
export const FileIcon = (p) => <Icon {...p}><path d="M7 3.5h7l4.5 4.5V18a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 18V6A2.5 2.5 0 0 1 7 3.5z" /><path d="M14 3.5V8h4.5" /></Icon>;
export const VideoIcon = (p) => <Icon {...p}><rect x="3.5" y="6" width="12" height="12" rx="2.5" /><path d="M15.5 10.5l5-3v9l-5-3" /></Icon>;
export const WalkIcon = (p) => <Icon {...p}><circle cx="13" cy="4.5" r="1.7" /><path d="M9 21l2.5-6-2-2.5 1-4.5 3.5 1 1.5 3 2.5 1M11.5 15l3.5 2 1 4M10.5 8L7.5 9.5 7 13" /></Icon>;
export const TransitIcon = (p) => <Icon {...p}><rect x="6" y="3.5" width="12" height="13" rx="3" /><path d="M6 11h12M9.5 13.8h.01M14.5 13.8h.01M8.5 16.5L6.5 20.5M15.5 16.5l2 4" /></Icon>;
export const CarIcon = (p) => <Icon {...p}><path d="M4 16.5v-3.5l2-5a2 2 0 0 1 1.9-1.3h8.2A2 2 0 0 1 18 8l2 5v3.5" /><path d="M4 13h16M4 16.5h16M6.5 16.5v2M17.5 16.5v2" /></Icon>;
export const BikeIcon = (p) => <Icon {...p}><circle cx="6" cy="16" r="3.5" /><circle cx="18" cy="16" r="3.5" /><path d="M6 16l4-7.5h5l3 7.5M10 8.5L13.5 16M9 6h2.5M14.5 6H17" /></Icon>;
export const BedIcon = (p) => <Icon {...p}><path d="M3.5 18.5v-12M3.5 15h17v3.5M20.5 15v-2.5a3 3 0 0 0-3-3H10V15" /><circle cx="6.8" cy="11.5" r="1.6" /></Icon>;
export const PlaneIcon = (p) => <Icon {...p}><path d="M10.5 13.5L3.5 11l1.5-1.5 7 .5 4.5-4.5c1-1 2.8-1.3 3.5-.5s.5 2.5-.5 3.5L15 13l.5 7-1.5 1.5-2.5-7-3 3v2.5L7 21.5 6 18l-3.5-1 1.5-1.5H6.5z" /></Icon>;
