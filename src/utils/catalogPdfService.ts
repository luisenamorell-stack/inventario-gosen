import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Product, StoreSettings } from '../types';
import {
  formatCurrencyL,
  preloadStoreLogoForPdf,
  printHtmlDocument,
} from './printPdfService';
import { cleanCategoryName } from './productSearch';
import { getProductColors } from './productColorUtils';
import { fetchPublicProductImagesByDocId } from '../firebase/firestoreService';

export type CatalogLayoutMode = 'visual-grid' | 'price-list';
export type CatalogSortMode = 'name-asc' | 'price-asc' | 'price-desc' | 'code-asc';

export interface CatalogPdfOptions {
  title: string;
  subtitle?: string;
  layout: CatalogLayoutMode;
  sortMode: CatalogSortMode;
  selectedCategories: string[]; // empty = all categories
  onlyInStock: boolean;
  showImages: boolean;
  showCashPrice: boolean;
  showCreditPrice: boolean;
  showSku: boolean;
  showVariants: boolean; // size + colors
  showStock: boolean;
  showCategoryIndex: boolean;
  showHeaderContact: boolean;
  searchQuery?: string;
  onlyDiscounted?: boolean;
  selectionMode?: 'all' | 'manual';
  includedIds?: Set<string>;
  excludedIds?: Set<string>;
  featuredIds?: Set<string>;
  showDiscountCallout?: boolean;
}

export interface CatalogCategoryGroup {
  category: string;
  products: Product[];
}

export interface ComputedCatalogPrice {
  regularPrice: number;
  discountAmount: number;
  finalPrice: number;
  hasDiscount: boolean;
  discountLabel: string;
  creditPrice: number;
  hasCreditPrice: boolean;
}

export function computeCatalogPricing(product: Product): ComputedCatalogPrice {
  const regularPrice = Math.max(0, Number(product.price) || 0);
  const rawDiscVal = Math.max(0, Number(product.discountValue) || 0);
  const legacyDisc = Math.max(0, Number(product.discount) || 0);

  let discountAmount = 0;
  let discountLabel = '';

  if (rawDiscVal > 0 && regularPrice > 0) {
    if (product.discountType === 'percent') {
      const pct = Math.min(100, rawDiscVal);
      discountAmount = Math.min(regularPrice, (regularPrice * pct) / 100);
      discountLabel = `-${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
    } else {
      discountAmount = Math.min(regularPrice, rawDiscVal);
      discountLabel = `-${formatCurrencyL(discountAmount)}`;
    }
  } else if (legacyDisc > 0 && regularPrice > 0) {
    discountAmount = Math.min(regularPrice, legacyDisc);
    discountLabel = `-${formatCurrencyL(discountAmount)}`;
  }

  const finalPrice = Math.max(0, Number((regularPrice - discountAmount).toFixed(2)));
  const creditPrice = Math.max(0, Number(product.creditPrice) || 0);

  return {
    regularPrice,
    discountAmount,
    finalPrice,
    hasDiscount: discountAmount > 0.009 && finalPrice < regularPrice,
    discountLabel,
    creditPrice,
    hasCreditPrice: creditPrice > 0,
  };
}

export function extractCatalogCategories(products: Product[]): { name: string; count: number; inStockCount: number }[] {
  const map = new Map<string, { name: string; count: number; inStockCount: number }>();
  for (const p of products || []) {
    const cat = cleanCategoryName(p.category) || 'General';
    const key = cat.toLowerCase();
    const existing = map.get(key);
    const hasStock = (Number(p.stock) || 0) > 0;
    if (existing) {
      existing.count += 1;
      if (hasStock) existing.inStockCount += 1;
    } else {
      map.set(key, { name: cat, count: 1, inStockCount: hasStock ? 1 : 0 });
    }
  }
  return Array.from(map.values()).sort((a, b) =>
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
  );
}

export function groupProductsByCategory(
  products: Product[],
  options: CatalogPdfOptions
): CatalogCategoryGroup[] {
  const selectedSet = new Set(
    (options.selectedCategories || []).map((c) => cleanCategoryName(c).toLowerCase()).filter(Boolean)
  );
  const query = (options.searchQuery || '').trim().toLowerCase();
  const excluded = options.excludedIds;
  const included = options.includedIds;
  const featured = options.featuredIds;
  const isManual = options.selectionMode === 'manual';

  const grouped = new Map<string, { label: string; items: Product[] }>();

  for (const p of products || []) {
    if (!p) continue;
    if (isManual) {
      if (!included || !included.has(p.id)) continue;
    } else if (excluded && excluded.has(p.id)) {
      continue;
    }
    if (options.onlyInStock && (Number(p.stock) || 0) <= 0) continue;
    if (options.onlyDiscounted && !computeCatalogPricing(p).hasDiscount) continue;

    const catLabel = cleanCategoryName(p.category) || 'General';
    const catKey = catLabel.toLowerCase();
    if (selectedSet.size > 0 && !selectedSet.has(catKey)) continue;

    if (query) {
      const hay = `${p.name || ''} ${p.code || ''} ${catLabel} ${p.size || ''} ${p.color || ''}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    const bucket = grouped.get(catKey);
    if (bucket) {
      bucket.items.push(p);
    } else {
      grouped.set(catKey, { label: catLabel, items: [p] });
    }
  }

  const sortProducts = (list: Product[]): Product[] => {
    const copy = [...list];
    copy.sort((a, b) => {
      const aFeat = featured?.has(a.id) ? 1 : 0;
      const bFeat = featured?.has(b.id) ? 1 : 0;
      if (aFeat !== bFeat) return bFeat - aFeat;
      if (options.sortMode === 'price-asc') {
        return computeCatalogPricing(a).finalPrice - computeCatalogPricing(b).finalPrice;
      }
      if (options.sortMode === 'price-desc') {
        return computeCatalogPricing(b).finalPrice - computeCatalogPricing(a).finalPrice;
      }
      if (options.sortMode === 'code-asc') {
        return String(a.code || '').localeCompare(String(b.code || ''), 'es', {
          numeric: true,
          sensitivity: 'base',
        });
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'es', {
        sensitivity: 'base',
      });
    });
    return copy;
  };

  return Array.from(grouped.values())
    .sort((a, b) => a.label.localeCompare(b.label, 'es', { sensitivity: 'base' }))
    .map((entry) => ({
      category: entry.label,
      products: sortProducts(entry.items),
    }));
}

function escapeCatalogHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeCatalogImageUrl(url?: string): string | null {
  const clean = String(url || '').trim();
  if (!clean) return null;
  if (
    clean.startsWith('data:image/') ||
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('/')
  ) {
    return clean;
  }
  return null;
}

function hexToRgbTuple(
  hex?: string,
  fallback: [number, number, number] = [15, 23, 42]
): [number, number, number] {
  const clean = (hex || '').trim().replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return fallback;
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function getBrandAccentHex(storeSettings?: StoreSettings): string {
  const candidate =
    storeSettings?.catalogAccentColor ||
    storeSettings?.invoiceTemplate?.accentColor ||
    '#0f766e';
  const clean = candidate.trim();
  return /^#[0-9a-fA-F]{6}$/.test(clean) ? clean : '#0f766e';
}

function buildProductVariantText(p: Product): string {
  const parts: string[] = [];
  if (p.size && p.size.trim()) parts.push(`Talla: ${p.size.trim()}`);
  const colors = getProductColors(p);
  if (colors.length > 0) {
    parts.push(colors.slice(0, 3).join(', ') + (colors.length > 3 ? ` +${colors.length - 3}` : ''));
  }
  return parts.join(' · ');
}

/**
 * Generates clean, XSS-safe, print-optimized HTML for direct printing or "Save as PDF".
 */
export function buildPrintableCatalogHtml(
  groups: CatalogCategoryGroup[],
  storeSettings: StoreSettings,
  options: CatalogPdfOptions
): string {
  const storeName = storeSettings?.storeName || 'Mi Tienda';
  const tagline = storeSettings?.tagline || '';
  const phone = storeSettings?.whatsappOrderPhone || storeSettings?.phone || '';
  const address = storeSettings?.address || '';
  const accentHex = getBrandAccentHex(storeSettings);
  const logoSrc = safeCatalogImageUrl(storeSettings?.logoUrl || '/store-logo.jpg');
  const totalProducts = groups.reduce((acc, g) => acc + g.products.length, 0);
  const dateStr = new Date().toLocaleDateString('es-HN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  const contactBits = [
    phone ? `Tel / WhatsApp: ${escapeCatalogHtml(phone)}` : '',
    address ? escapeCatalogHtml(address) : '',
  ].filter(Boolean);

  const indexSection =
    options.showCategoryIndex && groups.length > 1
      ? `
      <div style="margin:12px 0 18px 0;padding:10px 14px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;page-break-inside:avoid;">
        <div style="font-size:9.5px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:#475569;margin-bottom:6px;">
          Índice de Categorías (${groups.length})
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:6px 16px;font-size:10.5px;color:#0f172a;">
          ${groups
            .map(
              (g) =>
                `<span><strong>${escapeCatalogHtml(g.category)}</strong> <span style="color:#64748b;">(${g.products.length})</span></span>`
            )
            .join('')}
        </div>
      </div>
    `
      : '';

  const bodySections = groups
    .map((group) => {
      const catHeader = `
        <div style="margin-top:18px;margin-bottom:10px;padding:7px 12px;background:#0f172a;color:#ffffff;border-radius:6px;display:flex;justify-content:space-between;align-items:center;page-break-after:avoid;break-after:avoid;">
          <span style="font-size:12px;font-weight:800;letter-spacing:0.03em;text-transform:uppercase;">${escapeCatalogHtml(group.category)}</span>
          <span style="font-size:10px;color:#cbd5e1;font-weight:600;">${group.products.length} ${group.products.length === 1 ? 'artículo' : 'artículos'}</span>
        </div>
      `;

      if (options.layout === 'price-list') {
        const rows = group.products
          .map((p, idx) => {
            const pricing = computeCatalogPricing(p);
            const isFeatured = Boolean(options.featuredIds?.has(p.id));
            const showDisc = options.showDiscountCallout !== false && pricing.hasDiscount;
            const variants = options.showVariants ? buildProductVariantText(p) : '';
            const bg = idx % 2 === 0 ? '#ffffff' : '#f8fafc';
            return `
              <tr style="background:${bg};border-bottom:1px solid #e2e8f0;page-break-inside:avoid;break-inside:avoid;">
                ${
                  options.showSku
                    ? `<td style="padding:6px 8px;font-family:monospace;font-size:9.5px;color:#475569;white-space:nowrap;">${escapeCatalogHtml(p.code)}</td>`
                    : ''
                }
                <td style="padding:6px 8px;">
                  <div style="font-weight:700;font-size:10.5px;color:#0f172a;">
                    ${escapeCatalogHtml(p.name)}${
                      isFeatured
                        ? ` <span style="font-size:8.5px;font-weight:800;color:${accentHex};text-transform:uppercase;letter-spacing:0.04em;">· Destacado</span>`
                        : ''
                    }
                  </div>
                  ${
                    variants
                      ? `<div style="font-size:9px;color:#64748b;margin-top:1px;">${escapeCatalogHtml(variants)}</div>`
                      : ''
                  }
                </td>
                ${
                  options.showStock
                    ? `<td style="padding:6px 8px;text-align:center;font-size:10px;font-weight:600;color:${(Number(p.stock) || 0) > 0 ? '#0f172a' : '#b91c1c'};white-space:nowrap;">${Number(p.stock) || 0}</td>`
                    : ''
                }
                ${
                  options.showCashPrice
                    ? `<td style="padding:6px 8px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">
                        ${
                          pricing.hasDiscount
                            ? `<div style="font-size:8.5px;color:#94a3b8;">
                                <span style="text-decoration:line-through;">${escapeCatalogHtml(formatCurrencyL(pricing.regularPrice))}</span>${
                                  showDisc && pricing.discountLabel
                                    ? ` <span style="color:#b91c1c;font-weight:700;">${escapeCatalogHtml(pricing.discountLabel)}</span>`
                                    : ''
                                }
                              </div>`
                            : ''
                        }
                        <div style="font-size:11px;font-weight:800;color:${accentHex};">${escapeCatalogHtml(formatCurrencyL(pricing.finalPrice))}</div>
                      </td>`
                    : ''
                }
                ${
                  options.showCreditPrice
                    ? `<td style="padding:6px 8px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:10.5px;font-weight:700;color:#334155;">
                        ${pricing.hasCreditPrice ? escapeCatalogHtml(formatCurrencyL(pricing.creditPrice)) : '—'}
                      </td>`
                    : ''
                }
              </tr>
            `;
          })
          .join('');

        return `
          <section style="margin-bottom:14px;">
            ${catHeader}
            <table style="width:100%;border-collapse:collapse;border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;">
              <thead>
                <tr style="background:#f1f5f9;border-bottom:1px solid #cbd5e1;color:#334155;font-size:9px;text-transform:uppercase;letter-spacing:0.04em;">
                  ${options.showSku ? '<th style="padding:6px 8px;text-align:left;width:82px;">Código</th>' : ''}
                  <th style="padding:6px 8px;text-align:left;">Artículo</th>
                  ${options.showStock ? '<th style="padding:6px 8px;text-align:center;width:54px;">Stock</th>' : ''}
                  ${options.showCashPrice ? '<th style="padding:6px 8px;text-align:right;width:105px;">Precio Contado</th>' : ''}
                  ${options.showCreditPrice ? '<th style="padding:6px 8px;text-align:right;width:105px;">Precio Crédito</th>' : ''}
                </tr>
              </thead>
              <tbody>${rows}</tbody>
            </table>
          </section>
        `;
      }

      // Visual Grid Mode (3 columns)
      const cards = group.products
        .map((p) => {
          const pricing = computeCatalogPricing(p);
          const isFeatured = Boolean(options.featuredIds?.has(p.id));
          const showDisc = options.showDiscountCallout !== false && pricing.hasDiscount;
          const imgSrc = options.showImages
            ? safeCatalogImageUrl(p.img) || safeCatalogImageUrl(p.img2)
            : null;
          const variants = options.showVariants ? buildProductVariantText(p) : '';
          const metaLine = [
            isFeatured ? 'Destacado' : '',
            showDisc && pricing.discountLabel ? `Oferta ${pricing.discountLabel}` : '',
            options.showSku && p.code ? `Cód. ${p.code}` : '',
            options.showStock ? `Disp: ${Number(p.stock) || 0}` : '',
          ]
            .filter(Boolean)
            .join(' · ');

          const initials = String(p.name || 'A')
            .trim()
            .split(/\s+/)
            .slice(0, 2)
            .map((w) => w[0] || '')
            .join('')
            .toUpperCase();

          return `
            <div style="border:1px solid ${isFeatured ? accentHex : '#e2e8f0'};border-radius:10px;background:#ffffff;overflow:hidden;display:flex;flex-direction:column;page-break-inside:avoid;break-inside:avoid;">
              ${
                options.showImages
                  ? `<div style="height:132px;background:#f8fafc;border-bottom:1px solid #f1f5f9;display:flex;align-items:center;justify-content:center;padding:6px;overflow:hidden;">
                      ${
                        imgSrc
                          ? `<img src="${escapeCatalogHtml(imgSrc)}" alt="${escapeCatalogHtml(p.name)}" style="max-width:100%;max-height:100%;object-fit:contain;display:block;" />`
                          : `<div style="width:52px;height:52px;border-radius:10px;background:#e2e8f0;color:#475569;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:16px;letter-spacing:0.04em;">${escapeCatalogHtml(initials)}</div>`
                      }
                    </div>`
                  : ''
              }
              <div style="padding:9px 10px;display:flex;flex-direction:column;gap:4px;flex:1;">
                ${
                  metaLine
                    ? `<div style="font-size:8.5px;color:${isFeatured || showDisc ? accentHex : '#64748b'};font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeCatalogHtml(metaLine)}</div>`
                    : ''
                }
                <div style="font-size:11px;font-weight:700;color:#0f172a;line-height:1.3;min-height:28px;">${escapeCatalogHtml(p.name)}</div>
                ${
                  variants
                    ? `<div style="font-size:9px;color:#64748b;line-height:1.25;">${escapeCatalogHtml(variants)}</div>`
                    : ''
                }
                <div style="margin-top:auto;padding-top:6px;border-top:1px solid #f1f5f9;">
                  ${
                    options.showCashPrice
                      ? `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:4px;">
                          <span style="font-size:8.5px;color:#64748b;font-weight:600;">${options.showCreditPrice && pricing.hasCreditPrice ? 'Contado' : 'Precio'}</span>
                          <div style="text-align:right;font-variant-numeric:tabular-nums;">
                            ${
                              pricing.hasDiscount
                                ? `<span style="font-size:8.5px;color:#94a3b8;text-decoration:line-through;margin-right:4px;">${escapeCatalogHtml(formatCurrencyL(pricing.regularPrice))}</span>`
                                : ''
                            }
                            <span style="font-size:13px;font-weight:800;color:${accentHex};">${escapeCatalogHtml(formatCurrencyL(pricing.finalPrice))}</span>
                          </div>
                        </div>`
                      : ''
                  }
                  ${
                    options.showCreditPrice && pricing.hasCreditPrice
                      ? `<div style="display:flex;align-items:baseline;justify-content:space-between;gap:4px;margin-top:2px;">
                          <span style="font-size:8.5px;color:#64748b;font-weight:600;">Crédito</span>
                          <span style="font-size:10.5px;font-weight:700;color:#334155;font-variant-numeric:tabular-nums;">${escapeCatalogHtml(formatCurrencyL(pricing.creditPrice))}</span>
                        </div>`
                      : ''
                  }
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      return `
        <section style="margin-bottom:16px;">
          ${catHeader}
          <div style="display:grid;grid-template-columns:repeat(3, minmax(0, 1fr));gap:10px;">
            ${cards}
          </div>
        </section>
      `;
    })
    .join('');

  return `
    <div style="font-family:'Plus Jakarta Sans','Segoe UI',system-ui,sans-serif;color:#0f172a;">
      <!-- Store Editorial Header -->
      <div style="border-top:4px solid #0f172a;border-bottom:2px solid ${accentHex};padding:14px 0 12px 0;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:14px;">
        <div style="display:flex;align-items:center;gap:12px;">
          ${
            logoSrc
              ? `<img src="${escapeCatalogHtml(logoSrc)}" alt="${escapeCatalogHtml(storeName)}" style="width:54px;height:54px;object-fit:contain;border-radius:8px;border:1px solid #e2e8f0;background:#ffffff;padding:3px;" />`
              : ''
          }
          <div>
            <div style="font-size:18px;font-weight:900;letter-spacing:-0.01em;color:#0f172a;text-transform:uppercase;">${escapeCatalogHtml(storeName)}</div>
            ${
              tagline
                ? `<div style="font-size:10px;color:#475569;margin-top:1px;">${escapeCatalogHtml(tagline)}</div>`
                : ''
            }
            ${
              options.showHeaderContact && contactBits.length > 0
                ? `<div style="font-size:9.5px;color:#334155;font-weight:600;margin-top:3px;">${contactBits.join(' · ')}</div>`
                : ''
            }
          </div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:13px;font-weight:800;color:${accentHex};text-transform:uppercase;letter-spacing:0.03em;">${escapeCatalogHtml(options.title || 'Catálogo de Productos')}</div>
          ${
            options.subtitle
              ? `<div style="font-size:9.5px;color:#475569;margin-top:2px;">${escapeCatalogHtml(options.subtitle)}</div>`
              : ''
          }
          <div style="font-size:9px;color:#64748b;margin-top:3px;">${escapeCatalogHtml(dateStr)} · ${totalProducts} artículos · ${groups.length} ${groups.length === 1 ? 'categoría' : 'categorías'}</div>
        </div>
      </div>

      ${indexSection}
      ${bodySections}

      <div style="margin-top:18px;padding-top:8px;border-top:1px solid #cbd5e1;display:flex;justify-content:space-between;font-size:9px;color:#64748b;">
        <span>${escapeCatalogHtml(storeName)}${phone ? ` · WhatsApp: ${escapeCatalogHtml(phone)}` : ''}</span>
        <span>Precios sujetos a cambios sin previo aviso · ${escapeCatalogHtml(dateStr)}</span>
      </div>
    </div>
  `;
}

export function printProductCatalog(
  groups: CatalogCategoryGroup[],
  storeSettings: StoreSettings,
  options: CatalogPdfOptions
): void {
  const html = buildPrintableCatalogHtml(groups, storeSettings, options);
  const docTitle = `${options.title || 'Catálogo'} - ${storeSettings?.storeName || 'Tienda'}`;
  printHtmlDocument(html, docTitle, 'letter', storeSettings);
}

// ============================================================================
// IMAGE PRELOADER & COMPRESSOR FOR NATIVE MULTIPAGE PDF
// ============================================================================

interface LoadedPdfImage {
  dataUrl: string;
  width: number;
  height: number;
}

const catalogImageCache = new Map<string, LoadedPdfImage>();

function loadProductImageForPdf(rawUrl?: string, timeoutMs = 2600): Promise<LoadedPdfImage | null> {
  const safeUrl = safeCatalogImageUrl(rawUrl);
  if (!safeUrl) return Promise.resolve(null);
  const cached = catalogImageCache.get(safeUrl);
  if (cached) {
    return Promise.resolve(cached);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: LoadedPdfImage | null) => {
      if (settled) return;
      settled = true;
      if (val) {
        catalogImageCache.set(safeUrl, val);
      }
      resolve(val);
    };

    const timer = setTimeout(() => finish(null), timeoutMs);

    try {
      const img = new Image();
      if (!safeUrl.startsWith('data:')) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        clearTimeout(timer);
        try {
          const maxW = 360;
          const maxH = 270;
          const natW = Math.max(1, img.naturalWidth || img.width || 240);
          const natH = Math.max(1, img.naturalHeight || img.height || 180);
          const scale = Math.min(1, maxW / natW, maxH / natH);
          const targetW = Math.max(1, Math.round(natW * scale));
          const targetH = Math.max(1, Math.round(natH * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish(null);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
          finish({ dataUrl, width: targetW, height: targetH });
        } catch {
          finish(null);
        }
      };
      img.onerror = () => {
        clearTimeout(timer);
        finish(null);
      };
      img.src = safeUrl;
    } catch {
      clearTimeout(timer);
      finish(null);
    }
  });
}

function getPdfProductImageKey(p: Product): string {
  return String(p.id || p.code || '').trim();
}

async function preloadProductImagesBatch(
  products: Product[],
  companyId?: string,
  onProgress?: (loaded: number, total: number) => void
): Promise<Map<string, LoadedPdfImage | null>> {
  const result = new Map<string, LoadedPdfImage | null>();
  const uniqueProducts: Product[] = [];
  const seenKeys = new Set<string>();

  for (const p of products) {
    const key = getPdfProductImageKey(p);
    if (!key || seenKeys.has(key)) continue;
    seenKeys.add(key);
    uniqueProducts.push(p);
  }

  if (uniqueProducts.length === 0) {
    onProgress?.(1, 1);
    return result;
  }

  let completed = 0;
  const concurrency = 6;
  let cursor = 0;

  const worker = async () => {
    while (cursor < uniqueProducts.length) {
      const idx = cursor++;
      const prod = uniqueProducts[idx];
      const key = getPdfProductImageKey(prod);
      const directUrl = safeCatalogImageUrl(prod.img) || safeCatalogImageUrl(prod.img2);
      let loaded = directUrl ? await loadProductImageForPdf(directUrl) : null;

      // Recover real image from Firestore REST if local image was stripped or Hub proxy URL failed on static deploy
      if (!loaded && (prod.id || prod.code)) {
        const fetched = await fetchPublicProductImagesByDocId(
          prod.id || '',
          prod.companyId || companyId,
          prod.code
        ).catch(() => null);
        const recoveredUrl = safeCatalogImageUrl(fetched?.img) || safeCatalogImageUrl(fetched?.img2);
        if (recoveredUrl && recoveredUrl !== directUrl) {
          loaded = await loadProductImageForPdf(recoveredUrl);
        }
      }

      result.set(key, loaded);
      completed += 1;
      onProgress?.(completed, uniqueProducts.length);
    }
  };

  await Promise.all(
    Array.from({ length: Math.min(concurrency, uniqueProducts.length) }, () => worker())
  );
  return result;
}

/**
 * Generates and downloads a crisp multi-page Letter PDF catalog grouped by category with prices.
 */
export async function downloadProductCatalogPdf(
  groups: CatalogCategoryGroup[],
  storeSettings: StoreSettings,
  options: CatalogPdfOptions,
  onProgress?: (stage: string, percent: number) => void
): Promise<void> {
  onProgress?.('Cargando logotipo...', 5);
  const logoDataUrl = await preloadStoreLogoForPdf(storeSettings?.logoUrl);

  const allProducts = groups.flatMap((g) => g.products);
  let imageMap = new Map<string, LoadedPdfImage | null>();

  if (options.layout === 'visual-grid' && options.showImages) {
    onProgress?.('Preparando fotografías de artículos...', 12);
    imageMap = await preloadProductImagesBatch(
      allProducts,
      storeSettings?.companyId,
      (loaded, total) => {
        const pct = Math.min(82, 12 + Math.round((loaded / Math.max(1, total)) * 70));
        onProgress?.(`Preparando fotografías (${loaded}/${total})...`, pct);
      }
    );
  }

  onProgress?.('Maquetando páginas del catálogo PDF...', 88);

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth(); // 215.9mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 279.4mm
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 16;

  const storeName = (storeSettings?.storeName || 'Mi Tienda').trim();
  const tagline = (storeSettings?.tagline || '').trim();
  const phone = (storeSettings?.whatsappOrderPhone || storeSettings?.phone || '').trim();
  const address = (storeSettings?.address || '').trim();
  const accentRgb = hexToRgbTuple(getBrandAccentHex(storeSettings), [15, 118, 110]);
  const dateStr = new Date().toLocaleDateString('es-HN', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });

  // 1. Top Editorial Header Banner on Page 1
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 4.5, 'F');
  doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.rect(0, 4.5, pageWidth, 1.5, 'F');

  let y = 12;
  const logoSize = 18;
  const leftTextX = logoDataUrl ? marginX + logoSize + 4 : marginX;

  if (logoDataUrl) {
    doc.setDrawColor(226, 232, 240);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(marginX, y - 1.5, logoSize, logoSize, 2, 2, 'FD');
    try {
      doc.addImage(logoDataUrl, 'PNG', marginX + 1, y - 0.5, logoSize - 2, logoSize - 2, undefined, 'FAST');
    } catch {}
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  doc.text(storeName.toUpperCase(), leftTextX, y + 3.5);

  let leftY = y + 8;
  if (tagline) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(doc.splitTextToSize(tagline, 105)[0] || tagline, leftTextX, leftY);
    leftY += 4;
  }

  if (options.showHeaderContact) {
    const contactLine = [phone ? `Tel/WhatsApp: ${phone}` : '', address].filter(Boolean).join('  ·  ');
    if (contactLine) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(51, 65, 85);
      const wrappedContact = doc.splitTextToSize(contactLine, 108);
      doc.text(wrappedContact.slice(0, 2), leftTextX, leftY);
      leftY += wrappedContact.slice(0, 2).length * 3.6;
    }
  }

  // Right Catalog Title Block
  const rightX = pageWidth - marginX;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.text((options.title || 'CATÁLOGO DE PRODUCTOS').toUpperCase(), rightX, y + 3.5, {
    align: 'right',
  });

  let rightY = y + 8;
  if (options.subtitle && options.subtitle.trim()) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(options.subtitle.trim().slice(0, 55), rightX, rightY, { align: 'right' });
    rightY += 4;
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `${dateStr}  ·  ${allProducts.length} artículos  ·  ${groups.length} ${groups.length === 1 ? 'categoría' : 'categorías'}`,
    rightX,
    rightY,
    { align: 'right' }
  );

  y = Math.max(y + logoSize + 2, leftY + 2, rightY + 4);
  doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
  doc.setLineWidth(0.6);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // 2. Optional Category Index Summary Box
  if (options.showCategoryIndex && groups.length > 1) {
    const indexText = groups.map((g) => `${g.category} (${g.products.length})`).join('   ·   ');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const lines = doc.splitTextToSize(indexText, contentWidth - 8);
    const boxH = 8 + lines.length * 3.8;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.3);
    doc.roundedRect(marginX, y, contentWidth, boxH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`CATEGORÍAS INCLUIDAS (${groups.length})`, marginX + 4, y + 4.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(lines, marginX + 4, y + 9.2);
    y += boxH + 5;
  }

  const drawCategoryHeader = (categoryName: string, count: number, minBodyNeeded: number) => {
    const headerH = 8.5;
    if (y + headerH + minBodyNeeded > bottomLimit) {
      doc.addPage();
      y = 14;
    }
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(marginX, y, contentWidth, headerH, 1.8, 1.8, 'F');
    doc.setFillColor(accentRgb[0], accentRgb[1], accentRgb[2]);
    doc.rect(marginX, y, 2.2, headerH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(255, 255, 255);
    doc.text(categoryName.toUpperCase(), marginX + 5.5, y + 5.7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(203, 213, 225);
    doc.text(`${count} ${count === 1 ? 'artículo' : 'artículos'}`, pageWidth - marginX - 4, y + 5.6, {
      align: 'right',
    });

    y += headerH + 4;
  };

  // 3. Render Category Sections
  if (options.layout === 'price-list') {
    for (const group of groups) {
      drawCategoryHeader(group.category, group.products.length, 22);

      const headCols: string[] = [];
      if (options.showSku) headCols.push('Código');
      headCols.push('Artículo / Descripción');
      if (options.showStock) headCols.push('Stock');
      if (options.showCashPrice) headCols.push('Precio Contado');
      if (options.showCreditPrice) headCols.push('Precio Crédito');

      const bodyRows = group.products.map((p) => {
        const pricing = computeCatalogPricing(p);
        const isFeatured = Boolean(options.featuredIds?.has(p.id));
        const showDisc = options.showDiscountCallout !== false && pricing.hasDiscount;
        const variants = options.showVariants ? buildProductVariantText(p) : '';
        const titleWithTag = isFeatured ? `${p.name}  [DESTACADO]` : p.name;
        const nameCell = variants ? `${titleWithTag}\n${variants}` : titleWithTag;

        const row: string[] = [];
        if (options.showSku) row.push(String(p.code || ''));
        row.push(nameCell);
        if (options.showStock) row.push(String(Number(p.stock) || 0));
        if (options.showCashPrice) {
          row.push(
            pricing.hasDiscount
              ? `${formatCurrencyL(pricing.finalPrice)}\nAntes: ${formatCurrencyL(pricing.regularPrice)}${
                  showDisc && pricing.discountLabel ? ` (${pricing.discountLabel})` : ''
                }`
              : formatCurrencyL(pricing.finalPrice)
          );
        }
        if (options.showCreditPrice) {
          row.push(pricing.hasCreditPrice ? formatCurrencyL(pricing.creditPrice) : '—');
        }
        return row;
      });

      const columnStyles: Record<number, any> = {};
      let colIdx = 0;
      if (options.showSku) {
        columnStyles[colIdx++] = { cellWidth: 24, fontStyle: 'bold', textColor: [71, 85, 105] };
      }
      columnStyles[colIdx++] = { cellWidth: 'auto', textColor: [15, 23, 42] };
      if (options.showStock) {
        columnStyles[colIdx++] = { cellWidth: 16, halign: 'center', fontStyle: 'bold' };
      }
      if (options.showCashPrice) {
        columnStyles[colIdx++] = {
          cellWidth: 32,
          halign: 'right',
          fontStyle: 'bold',
          textColor: accentRgb,
        };
      }
      if (options.showCreditPrice) {
        columnStyles[colIdx++] = {
          cellWidth: 30,
          halign: 'right',
          fontStyle: 'bold',
          textColor: [51, 65, 85],
        };
      }

      autoTable(doc, {
        startY: y,
        head: [headCols],
        body: bodyRows,
        theme: 'grid',
        margin: { left: marginX, right: marginX, bottom: 18 },
        headStyles: {
          fillColor: [241, 245, 249],
          textColor: [51, 65, 85],
          fontSize: 8,
          fontStyle: 'bold',
          lineColor: [203, 213, 225],
          lineWidth: 0.2,
        },
        bodyStyles: {
          fontSize: 8.2,
          cellPadding: 2.6,
          lineColor: [226, 232, 240],
          lineWidth: 0.2,
        },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles,
      });

      const finalY = (doc as any).lastAutoTable?.finalY;
      y = (typeof finalY === 'number' ? finalY : y + 18) + 6;
    }
  } else {
    // Visual Grid Mode (3 columns)
    const cols = 3;
    const gapX = 4.5;
    const gapY = 4.5;
    const cardW = (contentWidth - gapX * (cols - 1)) / cols; // ~59.6mm
    const imgBoxH = options.showImages ? 35 : 0;
    const cardH = options.showImages
      ? options.showCreditPrice
        ? 73
        : 68
      : options.showCreditPrice
      ? 39
      : 34;

    for (const group of groups) {
      drawCategoryHeader(group.category, group.products.length, cardH + 2);

      for (let i = 0; i < group.products.length; i += cols) {
        if (y + cardH > bottomLimit) {
          doc.addPage();
          y = 14;
          // Repeat slim continuation bar for the category on new page
          doc.setFillColor(241, 245, 249);
          doc.roundedRect(marginX, y, contentWidth, 6.5, 1.5, 1.5, 'F');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(51, 65, 85);
          doc.text(`${group.category.toUpperCase()} (continuación)`, marginX + 3.5, y + 4.4);
          y += 9;
        }

        const rowItems = group.products.slice(i, i + cols);
        rowItems.forEach((p, colIndex) => {
          const cx = marginX + colIndex * (cardW + gapX);
          const cy = y;
          const pricing = computeCatalogPricing(p);
          const isFeatured = Boolean(options.featuredIds?.has(p.id));
          const showDisc = options.showDiscountCallout !== false && pricing.hasDiscount;

          // Card Container
          doc.setFillColor(255, 255, 255);
          if (isFeatured) {
            doc.setDrawColor(accentRgb[0], accentRgb[1], accentRgb[2]);
            doc.setLineWidth(0.5);
          } else {
            doc.setDrawColor(226, 232, 240);
            doc.setLineWidth(0.3);
          }
          doc.roundedRect(cx, cy, cardW, cardH, 2.2, 2.2, 'FD');

          let innerY = cy + 2.5;

          // Photo Container
          if (options.showImages) {
            doc.setFillColor(248, 250, 252);
            doc.rect(cx + 0.3, cy + 0.3, cardW - 0.6, imgBoxH, 'F');
            doc.setDrawColor(241, 245, 249);
            doc.line(cx, cy + imgBoxH, cx + cardW, cy + imgBoxH);

            const loadedImg = imageMap.get(getPdfProductImageKey(p)) || null;

            if (loadedImg) {
              const pad = 2.2;
              const availW = cardW - pad * 2;
              const availH = imgBoxH - pad * 2;
              const ratio = Math.min(availW / loadedImg.width, availH / loadedImg.height);
              const drawW = loadedImg.width * ratio;
              const drawH = loadedImg.height * ratio;
              const drawX = cx + (cardW - drawW) / 2;
              const drawY = cy + (imgBoxH - drawH) / 2;
              try {
                doc.addImage(loadedImg.dataUrl, 'JPEG', drawX, drawY, drawW, drawH, undefined, 'FAST');
              } catch {}
            } else {
              // Clean neutral monogram fallback
              const badgeSize = 14;
              const bx = cx + (cardW - badgeSize) / 2;
              const by = cy + (imgBoxH - badgeSize) / 2;
              doc.setFillColor(226, 232, 240);
              doc.roundedRect(bx, by, badgeSize, badgeSize, 2.5, 2.5, 'F');
              doc.setFont('helvetica', 'bold');
              doc.setFontSize(10);
              doc.setTextColor(71, 85, 105);
              const initials = String(p.name || 'A')
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0] || '')
                .join('')
                .toUpperCase();
              doc.text(initials || 'AR', cx + cardW / 2, by + 9, { align: 'center' });
            }

            innerY = cy + imgBoxH + 3.8;
          } else {
            innerY = cy + 5;
          }

          // Metadata Line (Destacado · Oferta · SKU · Stock)
          const metaParts: string[] = [];
          if (isFeatured) metaParts.push('DESTACADO');
          if (showDisc && pricing.discountLabel) metaParts.push(`OFERTA ${pricing.discountLabel}`);
          if (options.showSku && p.code) metaParts.push(`Cód. ${p.code}`);
          if (options.showStock) metaParts.push(`Disp: ${Number(p.stock) || 0}`);
          if (metaParts.length > 0) {
            doc.setFont('helvetica', isFeatured || showDisc ? 'bold' : 'normal');
            doc.setFontSize(6.7);
            if (isFeatured || showDisc) {
              doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
            } else {
              doc.setTextColor(100, 116, 139);
            }
            const metaLine = doc.splitTextToSize(metaParts.join(' · '), cardW - 6)[0] || '';
            doc.text(metaLine, cx + 3, innerY);
            innerY += 3.6;
          }

          // Product Name (max 2 lines)
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(8.5);
          doc.setTextColor(15, 23, 42);
          const nameLines = doc.splitTextToSize(String(p.name || 'Artículo'), cardW - 6).slice(0, 2);
          doc.text(nameLines, cx + 3, innerY);
          innerY += nameLines.length * 3.6 + 0.6;

          // Variants (Size / Colors)
          if (options.showVariants) {
            const variants = buildProductVariantText(p);
            if (variants) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(7);
              doc.setTextColor(100, 116, 139);
              const varLine = doc.splitTextToSize(variants, cardW - 6)[0] || '';
              doc.text(varLine, cx + 3, innerY);
            }
          }

          // Bottom Price Footer inside Card
          const priceBlockTop = cy + cardH - (options.showCreditPrice && pricing.hasCreditPrice ? 14.5 : 10.2);
          doc.setDrawColor(241, 245, 249);
          doc.setLineWidth(0.25);
          doc.line(cx + 3, priceBlockTop - 2.2, cx + cardW - 3, priceBlockTop - 2.2);

          if (options.showCashPrice) {
            const priceY = priceBlockTop + 2.4;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            doc.text(
              options.showCreditPrice && pricing.hasCreditPrice ? 'Contado' : 'Precio',
              cx + 3,
              priceY
            );

            if (pricing.hasDiscount) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(6.6);
              doc.setTextColor(148, 163, 184);
              const oldTxt = formatCurrencyL(pricing.regularPrice);
              doc.text(oldTxt, cx + cardW - 3, priceY - 3.3, { align: 'right' });
              const oldW = doc.getTextWidth(oldTxt);
              doc.setDrawColor(148, 163, 184);
              doc.line(cx + cardW - 3 - oldW, priceY - 4.1, cx + cardW - 3, priceY - 4.1);
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.5);
            doc.setTextColor(accentRgb[0], accentRgb[1], accentRgb[2]);
            doc.text(formatCurrencyL(pricing.finalPrice), cx + cardW - 3, priceY, { align: 'right' });
          }

          if (options.showCreditPrice && pricing.hasCreditPrice) {
            const credY = cy + cardH - 3.6;
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(7);
            doc.setTextColor(100, 116, 139);
            doc.text('Crédito', cx + 3, credY);

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.5);
            doc.setTextColor(51, 65, 85);
            doc.text(formatCurrencyL(pricing.creditPrice), cx + cardW - 3, credY, { align: 'right' });
          }
        });

        y += cardH + gapY;
      }

      y += 2;
    }
  }

  // 4. Page Footers on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(marginX, pageHeight - 11.5, pageWidth - marginX, pageHeight - 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    const leftFooter = [storeName, phone ? `WhatsApp: ${phone}` : '', options.title || 'Catálogo']
      .filter(Boolean)
      .join('  ·  ');
    doc.text(leftFooter.slice(0, 95), marginX, pageHeight - 7.2);

    doc.setFont('helvetica', 'bold');
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - marginX, pageHeight - 7.2, {
      align: 'right',
    });
  }

  onProgress?.('Descargando archivo PDF...', 100);
  const safeStoreSlug = storeName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '') || 'tienda';
  doc.save(`Catalogo_${safeStoreSlug}_${new Date().toISOString().slice(0, 10)}.pdf`);
}
