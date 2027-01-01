import type { ReactNode } from 'react';
import type { ArchiveCoverKind } from './sampleArchive';

interface ArchiveCoverProps {
  kind: ArchiveCoverKind;
  size?: 'small' | 'default' | 'large';
  title?: string;
  series?: string;
  className?: string;
}

function renderArtwork(kind: ArchiveCoverKind): ReactNode {
  switch (kind) {
    case 'coast':
      return (
        <>
          <rect width="120" height="120" fill="#e7d4b9" />
          <circle cx="89" cy="29" r="17" fill="#d69a70" />
          <path d="M0 67C24 60 37 70 55 67C75 64 97 53 120 59V120H0Z" fill="#214650" />
          <path d="M0 88C24 78 48 86 67 83C89 80 103 70 120 74V120H0Z" fill="#315e66" />
          <path d="M0 101C31 93 55 101 84 94C100 91 111 91 120 93" fill="none" stroke="#d9e0bd" strokeWidth="1.2" opacity=".6" />
          <path d="M15 35H46M15 39H38" fill="none" stroke="#5a496d" strokeWidth="1.2" opacity=".75" />
        </>
      );
    case 'moon':
      return (
        <>
          <rect width="120" height="120" fill="#211a33" />
          <circle cx="22" cy="23" r="1" fill="#f0f9c3" />
          <circle cx="46" cy="15" r=".8" fill="#f0f9c3" opacity=".7" />
          <circle cx="55" cy="36" r=".7" fill="#d9e1b3" />
          <circle cx="30" cy="55" r=".9" fill="#d9e1b3" opacity=".75" />
          <circle cx="99" cy="77" r=".8" fill="#f0f9c3" opacity=".65" />
          <circle cx="79" cy="42" r="25" fill="#dce9a0" />
          <circle cx="91" cy="32" r="23" fill="#211a33" />
          <circle cx="79" cy="42" r="34" fill="none" stroke="#8f84aa" strokeWidth="0.8" opacity=".55" />
          <path d="M13 99H105M13 104H67" fill="none" stroke="#706288" strokeWidth="0.9" opacity=".65" />
        </>
      );
    case 'summer':
      return (
        <>
          <rect width="120" height="120" fill="#e6a365" />
          <circle cx="67" cy="46" r="29" fill="#f3e7c7" />
          <path d="M0 84H120V120H0Z" fill="#244a52" />
          <path d="M0 95H120M0 103H120M0 111H120" fill="none" stroke="#d4e6b3" strokeWidth="1.8" opacity=".48" />
          <rect x="15" y="15" width="28" height="2.4" fill="#2c2342" />
          <circle cx="96" cy="70" r="4" fill="#b34737" />
        </>
      );
    case 'rain':
      return (
        <>
          <rect width="120" height="120" fill="#a9b7b3" />
          <g fill="none" stroke="#557079" strokeWidth="0.65" opacity=".35">
            <path d="M10 0V120M22 0V120M34 0V120M46 0V120M58 0V120M70 0V120M82 0V120M94 0V120M106 0V120M118 0V120" />
          </g>
          <rect x="28" y="27" width="64" height="54" fill="#f1edda" stroke="#2c2342" strokeWidth="3.2" />
          <path d="M60 27V81M28 54H92" fill="none" stroke="#2c2342" strokeWidth="0.8" opacity=".55" />
          <path d="M12 97L4 111M49 98L41 112M94 97L86 111" fill="none" stroke="#e4eee4" strokeWidth="1.4" opacity=".75" />
        </>
      );
    case 'flight':
      return (
        <>
          <rect width="120" height="120" fill="#ca5c42" />
          <path d="M-8 102C35 54 70 22 128 28" fill="none" stroke="#f1e3c8" strokeWidth="2.8" />
          <path d="M16 122C44 88 80 69 128 68" fill="none" stroke="#2c2342" strokeWidth="7" opacity=".84" />
          <path d="M59 35L98 52L68 60L57 53Z" fill="#f1e3c8" opacity=".92" />
          <circle cx="94" cy="89" r="9" fill="none" stroke="#f1e3c8" strokeWidth="1.2" opacity=".64" />
        </>
      );
    case 'garden':
      return (
        <>
          <rect width="120" height="120" fill="#d8cfe5" />
          <path d="M120 120V43C98 38 84 50 76 67C65 43 43 38 30 52C18 65 18 94 0 99V120Z" fill="#6a588d" />
          <circle cx="37" cy="75" r="25" fill="#dfa7b5" opacity=".88" />
          <circle cx="79" cy="52" r="13" fill="#f2e9c7" opacity=".9" />
          <path d="M80 120V68M63 79L80 86L95 75" fill="none" stroke="#33294e" strokeWidth="1.1" opacity=".6" />
          <circle cx="21" cy="27" r="2" fill="#6a588d" opacity=".5" />
        </>
      );
    case 'study':
      return (
        <>
          <rect width="120" height="120" fill="#d9e1d4" />
          <path d="M0 76C21 52 46 56 62 64C81 42 107 51 120 67V120H0Z" fill="#f7f3e6" />
          <path d="M0 92C24 72 47 76 66 85C88 72 108 78 120 85V120H0Z" fill="#b3c2b8" />
          <g fill="none" stroke="#554777" strokeWidth="0.6" opacity=".25">
            <path d="M18 0V120M40 0V120M62 0V120M84 0V120M106 0V120" />
          </g>
          <circle cx="89" cy="26" r="9" fill="none" stroke="#554777" strokeWidth="1.2" opacity=".68" />
          <path d="M89 13V26L98 31" fill="none" stroke="#554777" strokeWidth="1.2" opacity=".68" />
        </>
      );
    case 'tides':
      return (
        <>
          <rect width="120" height="120" fill="#203e4e" />
          <circle cx="92" cy="29" r="18" fill="#f2e7cb" />
          <path d="M0 66C23 55 40 64 58 68C83 73 100 58 120 56V120H0Z" fill="#3c6d71" />
          <path d="M0 82C24 75 48 93 68 88C89 83 103 73 120 78V120H0Z" fill="#83a598" />
          <path d="M0 99C24 93 44 103 70 99C91 95 104 90 120 94" fill="none" stroke="#f1e3c8" strokeWidth="1" opacity=".65" />
          <circle cx="26" cy="28" r="1.4" fill="#dce9a0" />
          <path d="M19 35H47" fill="none" stroke="#dce9a0" strokeWidth="0.9" opacity=".7" />
        </>
      );
  }
}

export function ArchiveCover({
  kind,
  size = 'default',
  title,
  series = 'TUNICATE — PRIVATE ARCHIVE',
  className = '',
}: ArchiveCoverProps) {
  const labelled = size === 'large' && Boolean(title);
  const titleId = labelled ? `archive-cover-title-${kind}-${title}` : undefined;

  return (
    <div
      className={[
        'archive-cover',
        `archive-cover--${size}`,
        `archive-cover--${kind}`,
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      data-kind={kind}
      role={labelled ? 'img' : undefined}
    aria-label={labelled ? `${title} album cover` : undefined}
      aria-hidden={labelled ? undefined : true}
    >
      <svg viewBox="0 0 120 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {renderArtwork(kind)}
      </svg>
      {labelled ? (
        <>
          <span className="archive-cover__series">{series}</span>
          <span id={titleId} className="archive-cover__caption">
            {title}
          </span>
        </>
      ) : null}
    </div>
  );
}
