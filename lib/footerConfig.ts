// Centralized Footer & Verified Social Link Configuration for NEED ELECTRO
// Supports Admin Panel management (via SystemSettings.footerConfig.socialLinks) with official brand color defaults.

export type SocialPlatform = 'Facebook' | 'Instagram' | 'YouTube' | 'LinkedIn' | 'WhatsApp' | 'TikTok';

export interface SocialLink {
  platform: SocialPlatform;
  url: string;
  verified: boolean;
  enabled?: boolean;
  handle: string;
  brandColor?: string;
  useBrandColor?: boolean;
  ariaLabel: {
    en: string;
    bn: string;
  };
  notes?: string;
}

export interface SocialBrandStyle {
  hex: string;
  background: string;
  hoverShadow: string;
  label: string;
}

export const SOCIAL_BRAND_STYLES: Record<SocialPlatform, SocialBrandStyle> = {
  Facebook: {
    hex: '#1877F2',
    background: '#1877F2',
    hoverShadow: '0 6px 18px rgba(24, 119, 242, 0.42)',
    label: 'Facebook Blue (#1877F2)',
  },
  Instagram: {
    hex: '#E4405F',
    background: 'linear-gradient(45deg, #F58529 0%, #DD2A7B 50%, #8134AF 80%, #515BD4 100%)',
    hoverShadow: '0 6px 18px rgba(221, 42, 123, 0.42)',
    label: 'Instagram Gradient (#DD2A7B)',
  },
  YouTube: {
    hex: '#FF0000',
    background: '#FF0000',
    hoverShadow: '0 6px 18px rgba(255, 0, 0, 0.40)',
    label: 'YouTube Red (#FF0000)',
  },
  LinkedIn: {
    hex: '#0A66C2',
    background: '#0A66C2',
    hoverShadow: '0 6px 18px rgba(10, 102, 194, 0.42)',
    label: 'LinkedIn Blue (#0A66C2)',
  },
  WhatsApp: {
    hex: '#25D366',
    background: '#25D366',
    hoverShadow: '0 6px 18px rgba(37, 211, 102, 0.42)',
    label: 'WhatsApp Green (#25D366)',
  },
  TikTok: {
    hex: '#010101',
    background: '#010101',
    hoverShadow: '0 6px 18px rgba(1, 1, 1, 0.35)',
    label: 'TikTok Black (#010101)',
  },
};

export const ALL_SOCIAL_PLATFORMS: SocialPlatform[] = [
  'Facebook',
  'Instagram',
  'YouTube',
  'LinkedIn',
  'WhatsApp',
  'TikTok',
];

export interface ManagedSocialLinkConfig {
  platform: SocialPlatform;
  url: string;
  enabled: boolean;
  useBrandColor: boolean;
  customColor: string;
}

export interface FooterSettings {
  mainWebsiteUrl: string;
  mainWebsiteLabel: {
    en: string;
    bn: string;
  };
  mainWebsitePurpose: {
    en: string;
    bn: string;
  };
  storeUrl: string;
  storeLabel: {
    en: string;
    bn: string;
  };
  storePurpose: {
    en: string;
    bn: string;
  };
  socialLinks: SocialLink[];
}

export const FOOTER_SETTINGS: FooterSettings = {
  mainWebsiteUrl: 'https://www.needelectro.com',
  mainWebsiteLabel: {
    en: 'NEED ELECTRO — Electrical & Technical Services',
    bn: 'নিড ইলেক্ট্রো — ইলেকট্রিক্যাল ও টেকনিক্যাল সার্ভিসেস',
  },
  mainWebsitePurpose: {
    en: 'Explore electrical engineering services, technical solutions, industrial installations, troubleshooting, and enterprise maintenance.',
    bn: 'ইলেকট্রিক্যাল ইঞ্জিনিয়ারিং সার্ভিস, টেকনিক্যাল সলিউশনস, ইন্ডাস্ট্রিয়াল ইন্সটলেশন এবং এন্টারপ্রাইজ মেইনটেন্যান্স দেখুন।',
  },
  storeUrl: 'https://www.needelectro.store',
  storeLabel: {
    en: 'NEED ELECTRO Store',
    bn: 'নিড ইলেক্ট্রো স্টোর',
  },
  storePurpose: {
    en: 'Browse original laptops, custom desktop PCs, CCTV surveillance equipment, electrical products, and gadgets with nationwide delivery.',
    bn: 'জেনুইন ল্যাপটপ, কাস্টম ডেস্কটপ পিসি, সিসিটিভি ক্যামেরা, ইলেকট্রিক্যাল পণ্য ও গ্যাজেট কিনুন হোম ডেলিভারিসহ।',
  },
  socialLinks: [
    {
      platform: 'Facebook',
      url: 'https://facebook.com/needelectro',
      verified: true,
      enabled: true,
      handle: '@needelectro',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.Facebook.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on Facebook',
        bn: 'ফেসবুকে নিড ইলেক্ট্রো',
      },
      notes: 'Verified Official Facebook Page for NEED ELECTRO (Moulvibazar & Bangladesh).',
    },
    {
      platform: 'Instagram',
      url: 'https://instagram.com/needelectro',
      verified: true,
      enabled: true,
      handle: '@needelectro',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.Instagram.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on Instagram',
        bn: 'ইনস্টাগ্রামে নিড ইলেক্ট্রো',
      },
      notes: 'Verified Official Instagram Profile for NEED ELECTRO.',
    },
    {
      platform: 'YouTube',
      url: 'https://youtube.com/@needelectro',
      verified: true,
      enabled: true,
      handle: '@needelectro',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.YouTube.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on YouTube',
        bn: 'ইউটিউবে নিড ইলেক্ট্রো',
      },
      notes: 'Verified Official YouTube Channel for NEED ELECTRO.',
    },
    {
      platform: 'LinkedIn',
      url: 'https://www.linkedin.com/company/need-electro',
      verified: false,
      enabled: false,
      handle: 'need-electro',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.LinkedIn.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on LinkedIn',
        bn: 'লিংকডইনে নিড ইলেক্ট্রো',
      },
    },
    {
      platform: 'WhatsApp',
      url: 'https://wa.me/8801733983752',
      verified: false,
      enabled: false,
      handle: '+8801733983752',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.WhatsApp.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on WhatsApp',
        bn: 'হোয়াটসঅ্যাপে নিড ইলেক্ট্রো',
      },
    },
    {
      platform: 'TikTok',
      url: 'https://www.tiktok.com/@needelectro',
      verified: false,
      enabled: false,
      handle: '@needelectro',
      useBrandColor: true,
      brandColor: SOCIAL_BRAND_STYLES.TikTok.hex,
      ariaLabel: {
        en: 'NEED ELECTRO on TikTok',
        bn: 'টিকটকে নিড ইলেক্ট্রো',
      },
    },
  ],
};

const PLATFORM_DOMAIN_WHITELIST: Record<SocialPlatform, RegExp> = {
  Facebook: /^https:\/\/(www\.|m\.)?(facebook\.com|fb\.com)\/.+$/i,
  Instagram: /^https:\/\/(www\.)?instagram\.com\/.+$/i,
  YouTube: /^https:\/\/(www\.)?(youtube\.com|youtu\.be)\/.+$/i,
  LinkedIn: /^https:\/\/(www\.)?linkedin\.com\/.+$/i,
  WhatsApp: /^https:\/\/(wa\.me|api\.whatsapp\.com)\/.+$/i,
  TikTok: /^https:\/\/(www\.)?tiktok\.com\/.+$/i,
};

export function isValidSocialUrl(platform: SocialPlatform, url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return false;
    const rule = PLATFORM_DOMAIN_WHITELIST[platform];
    return rule ? rule.test(url.trim()) : false;
  } catch {
    return false;
  }
}

export function getVerifiedSocialLinks(): SocialLink[] {
  return FOOTER_SETTINGS.socialLinks.filter(
    (link) => (link.enabled ?? link.verified) === true && isValidSocialUrl(link.platform, link.url)
  );
}

/**
 * Returns default editable social config list for the Admin Panel.
 */
export function getDefaultManagedSocialLinks(settings?: any): ManagedSocialLinkConfig[] {
  const savedList: any[] = Array.isArray(settings?.footerConfig?.socialLinks)
    ? settings.footerConfig.socialLinks
    : [];

  return ALL_SOCIAL_PLATFORMS.map((platform) => {
    const saved = savedList.find(
      (s) => String(s?.platform || '').toLowerCase() === platform.toLowerCase()
    );
    const def = FOOTER_SETTINGS.socialLinks.find((d) => d.platform === platform);

    let fallbackUrl = def?.url || '';
    if (platform === 'Facebook' && settings?.facebookUrl) fallbackUrl = settings.facebookUrl;
    if (platform === 'YouTube' && settings?.youtubeUrl) fallbackUrl = settings.youtubeUrl;
    if (platform === 'LinkedIn' && settings?.linkedinUrl) fallbackUrl = settings.linkedinUrl;

    return {
      platform,
      url: typeof saved?.url === 'string' && saved.url.trim() ? saved.url.trim() : fallbackUrl,
      enabled: typeof saved?.enabled === 'boolean' ? saved.enabled : Boolean(def?.enabled ?? def?.verified),
      useBrandColor: typeof saved?.useBrandColor === 'boolean' ? saved.useBrandColor : true,
      customColor:
        typeof saved?.customColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(saved.customColor)
          ? saved.customColor
          : SOCIAL_BRAND_STYLES[platform].hex,
    };
  });
}

/**
 * Resolves live public social links from SystemSettings API response,
 * falling back to verified defaults with official brand colors.
 */
export function resolvePublicSocialLinks(settings?: any): SocialLink[] {
  const managed = getDefaultManagedSocialLinks(settings);
  return managed
    .filter((item) => item.enabled && isValidSocialUrl(item.platform, item.url))
    .map((item) => {
      const def = FOOTER_SETTINGS.socialLinks.find((d) => d.platform === item.platform);
      return {
        platform: item.platform,
        url: item.url,
        verified: true,
        enabled: true,
        handle: def?.handle || '@needelectro',
        useBrandColor: item.useBrandColor,
        brandColor: item.useBrandColor ? SOCIAL_BRAND_STYLES[item.platform].hex : item.customColor,
        ariaLabel: def?.ariaLabel || {
          en: `NEED ELECTRO on ${item.platform}`,
          bn: `${item.platform}-এ নিড ইলেক্ট্রো`,
        },
      };
    });
}
