/** Language / country labels used by filters, tooltips and the inspector. */

export interface LocaleOption {
  code: string;
  label: string;
  short: string;
}

export const LANGUAGES: LocaleOption[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ja', label: 'Japanese', short: 'JA' },
  { code: 'ko', label: 'Korean', short: 'KO' },
  { code: 'hi', label: 'Hindi', short: 'HI' },
  { code: 'si', label: 'Sinhala', short: 'SI' },
  { code: 'ta', label: 'Tamil', short: 'TA' },
  { code: 'te', label: 'Telugu', short: 'TE' },
  { code: 'ml', label: 'Malayalam', short: 'ML' },
  { code: 'bn', label: 'Bengali', short: 'BN' },
  { code: 'mr', label: 'Marathi', short: 'MR' },
  { code: 'pa', label: 'Punjabi', short: 'PA' },
  { code: 'ur', label: 'Urdu', short: 'UR' },
  { code: 'es', label: 'Spanish', short: 'ES' },
  { code: 'fr', label: 'French', short: 'FR' },
  { code: 'de', label: 'German', short: 'DE' },
  { code: 'it', label: 'Italian', short: 'IT' },
  { code: 'pt', label: 'Portuguese', short: 'PT' },
  { code: 'ru', label: 'Russian', short: 'RU' },
  { code: 'zh', label: 'Chinese', short: 'ZH' },
  { code: 'cn', label: 'Cantonese', short: 'CN' },
  { code: 'th', label: 'Thai', short: 'TH' },
  { code: 'id', label: 'Indonesian', short: 'ID' },
  { code: 'vi', label: 'Vietnamese', short: 'VI' },
  { code: 'tr', label: 'Turkish', short: 'TR' },
  { code: 'fa', label: 'Persian', short: 'FA' },
  { code: 'ar', label: 'Arabic', short: 'AR' },
  { code: 'he', label: 'Hebrew', short: 'HE' },
  { code: 'pl', label: 'Polish', short: 'PL' },
  { code: 'nl', label: 'Dutch', short: 'NL' },
  { code: 'sv', label: 'Swedish', short: 'SV' },
  { code: 'da', label: 'Danish', short: 'DA' },
  { code: 'no', label: 'Norwegian', short: 'NO' },
  { code: 'fi', label: 'Finnish', short: 'FI' },
  { code: 'uk', label: 'Ukrainian', short: 'UK' },
  { code: 'el', label: 'Greek', short: 'EL' },
  { code: 'cs', label: 'Czech', short: 'CS' },
  { code: 'hu', label: 'Hungarian', short: 'HU' },
  { code: 'ro', label: 'Romanian', short: 'RO' },
  { code: 'is', label: 'Icelandic', short: 'IS' },
  { code: 'tl', label: 'Tagalog', short: 'TL' },
];

export const COUNTRIES: LocaleOption[] = [
  { code: 'US', label: 'United States', short: 'US' },
  { code: 'GB', label: 'United Kingdom', short: 'UK' },
  { code: 'JP', label: 'Japan', short: 'JP' },
  { code: 'KR', label: 'South Korea', short: 'KR' },
  { code: 'IN', label: 'India', short: 'IN' },
  { code: 'LK', label: 'Sri Lanka', short: 'LK' },
  { code: 'CN', label: 'China', short: 'CN' },
  { code: 'HK', label: 'Hong Kong', short: 'HK' },
  { code: 'TW', label: 'Taiwan', short: 'TW' },
  { code: 'FR', label: 'France', short: 'FR' },
  { code: 'ES', label: 'Spain', short: 'ES' },
  { code: 'DE', label: 'Germany', short: 'DE' },
  { code: 'IT', label: 'Italy', short: 'IT' },
  { code: 'BR', label: 'Brazil', short: 'BR' },
  { code: 'MX', label: 'Mexico', short: 'MX' },
  { code: 'AR', label: 'Argentina', short: 'AR' },
  { code: 'CA', label: 'Canada', short: 'CA' },
  { code: 'AU', label: 'Australia', short: 'AU' },
  { code: 'NZ', label: 'New Zealand', short: 'NZ' },
  { code: 'SE', label: 'Sweden', short: 'SE' },
  { code: 'DK', label: 'Denmark', short: 'DK' },
  { code: 'NO', label: 'Norway', short: 'NO' },
  { code: 'FI', label: 'Finland', short: 'FI' },
  { code: 'IE', label: 'Ireland', short: 'IE' },
  { code: 'PL', label: 'Poland', short: 'PL' },
  { code: 'RU', label: 'Russia', short: 'RU' },
  { code: 'UA', label: 'Ukraine', short: 'UA' },
  { code: 'TR', label: 'Türkiye', short: 'TR' },
  { code: 'IR', label: 'Iran', short: 'IR' },
  { code: 'IL', label: 'Israel', short: 'IL' },
  { code: 'EG', label: 'Egypt', short: 'EG' },
  { code: 'NG', label: 'Nigeria', short: 'NG' },
  { code: 'ZA', label: 'South Africa', short: 'ZA' },
  { code: 'TH', label: 'Thailand', short: 'TH' },
  { code: 'ID', label: 'Indonesia', short: 'ID' },
  { code: 'PH', label: 'Philippines', short: 'PH' },
  { code: 'VN', label: 'Vietnam', short: 'VN' },
  { code: 'PK', label: 'Pakistan', short: 'PK' },
  { code: 'BD', label: 'Bangladesh', short: 'BD' },
  { code: 'NP', label: 'Nepal', short: 'NP' },
  { code: 'IS', label: 'Iceland', short: 'IS' },
];

const languageMap = new Map(LANGUAGES.map((entry) => [entry.code, entry]));
const countryMap = new Map(COUNTRIES.map((entry) => [entry.code, entry]));

export function languageLabel(code: string | undefined): string {
  if (!code) return 'Unknown';
  return languageMap.get(code)?.label ?? code.toUpperCase();
}

export function countryLabel(code: string | undefined): string {
  if (!code) return 'Unknown';
  return countryMap.get(code)?.label ?? code.toUpperCase();
}

export function languageShort(code: string | undefined): string {
  if (!code) return '—';
  return languageMap.get(code)?.short ?? code.toUpperCase().slice(0, 2);
}

export function countryShort(code: string | undefined): string {
  if (!code) return '—';
  return countryMap.get(code)?.short ?? code.toUpperCase().slice(0, 2);
}
