export type GelatoFormatKey = 'vaso_4oz' | 'vaso_6oz' | 'cono' | 'litro';

export interface FormatEntryConfig {
  enabled?: boolean;
  image?: string | null;
  price?: number | null;
  price2?: number | null;
}

export type ProductFormatConfig = Partial<Record<GelatoFormatKey, FormatEntryConfig>>;

export interface FormatGroupInfo {
  key: GelatoFormatKey;
  label: string;
  shortLabel: string;
  emoji: string;
  description: string;
  mediaGroup: string;
  whiteCard: boolean;
}

export const GELATO_FORMAT_GROUPS: FormatGroupInfo[] = [
  {
    key: 'vaso_4oz',
    label: 'Vaso 4 oz (Pequeño)',
    shortLabel: 'Vaso 4 oz',
    emoji: '🍨',
    description: '1 sabor — Vaso pequeño de 4 oz',
    mediaGroup: 'Vasos 4 oz (Café clarito)',
    whiteCard: true,
  },
  {
    key: 'vaso_6oz',
    label: 'Vaso 6 oz (Grande)',
    shortLabel: 'Vaso 6 oz',
    emoji: '🍨',
    description: '2 sabores — Vaso grande de 6 oz',
    mediaGroup: 'Vasos 6 oz (Tarrina azul)',
    whiteCard: false,
  },
  {
    key: 'cono',
    label: 'Conos (1 y 2 Sabores)',
    shortLabel: 'Conos',
    emoji: '🍦',
    description: 'Cono 1 sabor y Cono 2 sabores',
    mediaGroup: 'Conos Waffle',
    whiteCard: true,
  },
  {
    key: 'litro',
    label: 'Litro Familiar',
    shortLabel: 'Litro',
    emoji: '🧊',
    description: 'Envase familiar 1000 ml (2 sabores)',
    mediaGroup: 'Envases 1 Litro (Abiertos)',
    whiteCard: true,
  },
];

export const GELATO_CATEGORY_IDS = [1, 2, 3];

export function isGelatoProduct(product: { categoryId?: number; category_id?: number }): boolean {
  const catId = Number(product.categoryId ?? product.category_id);
  return GELATO_CATEGORY_IDS.includes(catId);
}

export function posFormatToKey(format: { id: string; container?: string }): GelatoFormatKey {
  if (format.container === 'Cono' || format.id.startsWith('cono')) return 'cono';
  if (format.id === 'vaso_pequeno') return 'vaso_4oz';
  if (format.id === 'litro' || format.container === 'Familiar') return 'litro';
  return 'vaso_6oz';
}

export function getLegacyFlavorSlug(name: string): string {
  const nameLower = (name || '').toLowerCase();
  if (nameLower.includes('sin azúcar') || nameLower.includes('sin azucar') || nameLower.includes('sa')) return 'pistacho-sin-azucar';
  if (nameLower.includes('pistacho')) return 'pistacho';
  if (nameLower.includes('chocolate')) return 'chocolate';
  if (nameLower.includes('avellana')) return 'avellana';
  if (nameLower.includes('vainilla')) return 'vainilla';
  if (nameLower.includes('stracciatella')) return 'stracciatella';
  if (nameLower.includes('maracuyá y corozo') || nameLower.includes('maracuya y corozo')) return 'maracuya-corozo';
  if (nameLower.includes('maracuyá') || nameLower.includes('maracuya')) return 'maracuya';
  if (nameLower.includes('corozo')) return 'corozo';
  if (nameLower.includes('amarena')) return 'yogurt-amarenas';
  if (nameLower.includes('milo')) return 'milo';
  if (nameLower.includes('coco')) return 'coco-almendra';
  if (nameLower.includes('queso') || nameLower.includes('bocadillo')) return 'queso-bocadillo';
  return '';
}

export function isFlavorEnabledInFormat(
  product: { formatConfig?: ProductFormatConfig | null },
  formatKey: GelatoFormatKey
): boolean {
  const entry = product.formatConfig?.[formatKey];
  if (!entry) return true;
  return entry.enabled !== false;
}

export function getFlavorFormatImage(
  product: { name: string; image?: string | null; formatConfig?: ProductFormatConfig | null },
  formatKey: GelatoFormatKey
): string | null {
  // 1. Custom image explicitly set for this format always takes precedence
  const customFormatImg = product.formatConfig?.[formatKey]?.image;
  if (customFormatImg && customFormatImg.trim() !== '') {
    return customFormatImg;
  }

  // 2. For Vaso 6 oz (default main presentation), use product.image
  if (formatKey === 'vaso_6oz') {
    return product.image || null;
  }

  // 3. For built-in flavors, fall back to their pre-generated per-format image
  const slug = getLegacyFlavorSlug(product.name);
  if (slug) {
    if (formatKey === 'cono') return `/images/gelatos/conos/${slug}.webp`;
    if (formatKey === 'vaso_4oz') return `/images/gelatos/vaso4oz/${slug}.webp`;
    if (formatKey === 'litro') return `/images/gelatos/litro/${slug}.webp`;
  }

  // 4. Fallback to product's main image
  return product.image || null;
}

export function getFormatDisplayPrice(
  product: { price: number; sizes?: { name: string; price: number }[] | null; formatConfig?: ProductFormatConfig | null },
  formatKey: GelatoFormatKey,
  scoops: number = 1
): number {
  const entry = product.formatConfig?.[formatKey];
  if (formatKey === 'cono' && scoops === 2 && entry?.price2 && entry.price2 > 0) {
    return entry.price2;
  }
  if (entry?.price && entry.price > 0) {
    return entry.price;
  }
  const sizes = product.sizes;
  if (sizes && Array.isArray(sizes) && sizes.length > 0) {
    if (formatKey === 'vaso_4oz' || (formatKey === 'cono' && scoops === 1)) {
      const sz = sizes.find(s => /peque/i.test(s.name) || /1/i.test(s.name));
      if (sz?.price) return sz.price;
    } else if (formatKey === 'vaso_6oz' || (formatKey === 'cono' && scoops === 2)) {
      const sz = sizes.find(s => /gran/i.test(s.name) || /2/i.test(s.name));
      if (sz?.price) return sz.price;
    } else if (formatKey === 'litro') {
      const sz = sizes.find(s => /litro/i.test(s.name) || /1000/i.test(s.name) || /familiar/i.test(s.name));
      if (sz?.price) return sz.price;
    }
  }
  return product.price;
}

export function buildDefaultFormatConfig(onlyFormat?: GelatoFormatKey | null): ProductFormatConfig {
  return {
    vaso_4oz: { enabled: !onlyFormat || onlyFormat === 'vaso_4oz' },
    vaso_6oz: { enabled: !onlyFormat || onlyFormat === 'vaso_6oz' },
    cono: { enabled: !onlyFormat || onlyFormat === 'cono' },
    litro: { enabled: !onlyFormat || onlyFormat === 'litro' },
  };
}
