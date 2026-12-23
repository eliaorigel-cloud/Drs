import React from 'react';

export const AXIOM_CYBER_DEFENSE_LOGO_SRC =
  '/assets/aistudio/3D_logo_for_Axiom_Cyber_20261026232952_7dfd36b1.jpg';
export const AXIOM_METALLIC_CYBER_LOGO_SRC =
  '/assets/aistudio/A_futuristic_metallic_cyber_logo_bc67771c_131f1c42.jpg';
export const AXIOM_SECURITY_ASTROLABE_LOGO_SRC =
  '/assets/aistudio/A_futuristic_metallic_cyber_logo_bc67771c_131f1c42.jpg';

export type AxiomLogoVariant = 'both' | 'cyber' | 'security' | 'metallic';
export type AxiomLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | 'corner' | 'banner' | 'aspect';

export interface AxiomLogoProps {
  variant?: AxiomLogoVariant;
  size?: AxiomLogoSize;
  hideSecondOnMobile?: boolean;
  showStatusDot?: boolean;
  showBadges?: boolean;
  cyberBadgeText?: string;
  securityBadgeText?: string;
  badgePosition?: 'bottom-right' | 'bottom-left';
  cyberBorderColor?: string;
  onClickCyber?: () => void;
  onClickSecurity?: () => void;
  cyberTitle?: string;
  securityTitle?: string;
  className?: string;
}

const SIZE_CLASSES: Record<AxiomLogoSize, string> = {
  xs: 'w-10 h-10 rounded-lg',
  sm: 'w-12 h-12 rounded-xl',
  md: 'w-14 h-14 sm:w-16 sm:h-16 rounded-xl',
  lg: 'w-18 h-18 sm:w-22 sm:h-22 rounded-2xl',
  xl: 'w-24 h-24 sm:w-28 sm:h-28 rounded-2xl',
  corner: 'w-28 h-18 sm:w-36 sm:h-24 md:w-44 md:h-28 rounded-2xl',
  banner: 'w-32 h-22 sm:w-40 sm:h-26 rounded-2xl',
  aspect: 'w-full aspect-video rounded-xl',
};

export const AxiomLogo: React.FC<AxiomLogoProps> = ({
  variant = 'both',
  size = 'md',
  hideSecondOnMobile = false,
  showBadges = false,
  cyberBadgeText = '3D SHIELD CREST',
  securityBadgeText = 'METALLIC ASTROLABE',
  badgePosition = 'bottom-right',
  cyberBorderColor,
  onClickCyber,
  onClickSecurity,
  cyberTitle = 'Axiom Cyber Defense 3D Shield Emblem',
  securityTitle = 'Axiom Cyber Defense Metallic Astrolabe Emblem',
  className = '',
}) => {
  const sizeClass = SIZE_CLASSES[size];
  const badgePosClass =
    badgePosition === 'bottom-left' ? 'bottom-1.5 left-1.5' : 'bottom-1 right-1';

  const renderCyberShieldLogo = () => {
    const InteractiveTag = onClickCyber ? 'button' : 'div';
    return (
      <InteractiveTag
        type={onClickCyber ? 'button' : undefined}
        onClick={onClickCyber}
        title={cyberTitle}
        style={cyberBorderColor ? { borderColor: cyberBorderColor } : undefined}
        className={`relative group ${sizeClass} overflow-hidden border border-cyan-400/80 shadow-[0_0_20px_rgba(6,182,212,0.4)] bg-black shrink-0 transition-transform duration-200 ${
          onClickCyber ? 'cursor-pointer hover:scale-105 hover:border-cyan-200' : ''
        }`}
      >
        <img
          src={AXIOM_CYBER_DEFENSE_LOGO_SRC}
          alt="Axiom Cyber Defense 3D Shield Logo"
          className="w-full h-full object-cover"
        />
        {showBadges && (
          <span
            className={`absolute ${badgePosClass} px-1.5 py-0.5 rounded bg-black/90 text-[8px] sm:text-[9px] font-mono text-cyan-300 border border-cyan-400/50 font-semibold tracking-tight`}
          >
            {cyberBadgeText}
          </span>
        )}
      </InteractiveTag>
    );
  };

  const renderMetallicAstrolabeLogo = () => {
    const InteractiveTag = onClickSecurity ? 'button' : 'div';
    const responsiveVisibility =
      variant === 'both' && hideSecondOnMobile ? 'hidden sm:block' : 'block';

    return (
      <InteractiveTag
        type={onClickSecurity ? 'button' : undefined}
        onClick={onClickSecurity}
        title={securityTitle}
        className={`${responsiveVisibility} relative group ${sizeClass} overflow-hidden border border-cyan-300/80 shadow-[0_0_20px_rgba(34,211,238,0.4)] bg-black shrink-0 transition-transform duration-200 ${
          onClickSecurity ? 'cursor-pointer hover:scale-105 hover:border-white' : ''
        }`}
      >
        <img
          src={AXIOM_METALLIC_CYBER_LOGO_SRC}
          alt="Axiom Cyber Defense Metallic Astrolabe Logo"
          className="w-full h-full object-cover"
        />
        {showBadges && (
          <span
            className={`absolute ${badgePosClass} px-1.5 py-0.5 rounded bg-black/90 text-[8px] sm:text-[9px] font-mono text-cyan-200 border border-cyan-300/50 font-semibold tracking-tight`}
          >
            {securityBadgeText}
          </span>
        )}
      </InteractiveTag>
    );
  };

  if (variant === 'cyber') {
    return className ? <div className={className}>{renderCyberShieldLogo()}</div> : renderCyberShieldLogo();
  }

  if (variant === 'security' || variant === 'metallic') {
    return className ? (
      <div className={className}>{renderMetallicAstrolabeLogo()}</div>
    ) : (
      renderMetallicAstrolabeLogo()
    );
  }

  const defaultContainerClass =
    size === 'aspect'
      ? 'grid grid-cols-2 gap-3 w-full'
      : 'flex items-center gap-2.5 shrink-0';

  return (
    <div className={className || defaultContainerClass}>
      {renderCyberShieldLogo()}
      {renderMetallicAstrolabeLogo()}
    </div>
  );
};
